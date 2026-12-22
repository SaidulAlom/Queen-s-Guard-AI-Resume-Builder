import 'server-only';
import { createHash } from 'node:crypto';
import { getServerEnv } from '@/lib/env';
import { createAdminSupabaseClient } from '@/lib/supabase/server';
import { verifyWebhookSignature } from '@/lib/billing/payment-policy';
import { resolveWebhookSecret } from '@/lib/billing/checkout';
import { ApiError } from '@/lib/api';
import { executeAutoRefundForPayment } from '@/lib/billing/refund-runner';
import { planRenewalSummary } from '@/lib/billing/pricing';

interface PaymentEntity {
  id?: string;
  order_id?: string;
  subscription_id?: string | null;
  amount?: number | string;
  currency?: string;
  method?: string;
  status?: string;
  email?: string | null;
  created_at?: number;
  [k: string]: unknown;
}

interface SubscriptionEntity {
  id?: string;
  status?: string;
  current_start?: number | null;
  current_end?: number | null;
  ended_at?: number | null;
  charge_at?: number | null;
  [k: string]: unknown;
}

interface RefundEntity {
  id?: string;
  payment_id?: string;
  amount?: number;
  status?: string;
  created_at?: number;
  [k: string]: unknown;
}

interface WebhookBody {
  event?: string;
  created_at?: number;
  test_simulator?: boolean;
  payload?: {
    payment?: { entity?: PaymentEntity };
    order?: { entity?: { id?: string; amount?: number; currency?: string } };
    subscription?: { entity?: SubscriptionEntity };
    refund?: { entity?: RefundEntity };
  };
}

function isoFromEpoch(sec: number | null | undefined): string {
  if (typeof sec === 'number' && Number.isFinite(sec) && sec > 0) return new Date(sec * 1000).toISOString();
  return new Date().toISOString();
}

function validIsoOrNull(sec: number | null | undefined): string | null {
  if (typeof sec === 'number' && Number.isFinite(sec) && sec > 0) return new Date(sec * 1000).toISOString();
  return null;
}

export async function handleVerifiedRazorpayEvent(body: WebhookBody, opts: { secretSource: 'razorpay' | 'local_simulator' }): Promise<{ handled: boolean; detail: string }> {
  const admin = createAdminSupabaseClient();
  const eventName = body.event ?? '';
  const gatewayTime = isoFromEpoch(body.created_at);

  if (opts.secretSource === 'local_simulator') {
    if (body.test_simulator !== true) {
      throw new ApiError('SIMULATOR_FLAG_REQUIRED', 'Local simulator webhook secret can only verify test_simulator events.', 403);
    }
  }

  if (eventName === 'payment.captured') {
    const p = body.payload?.payment?.entity;
    if (!p?.id || !p.order_id) throw new ApiError('INVALID_PAYMENT_EVENT', 'Captured event is missing payment or order id.', 400);
    const isSimPayment = String(p.order_id).startsWith('order_SIM_') || opts.secretSource === 'local_simulator';
    if (opts.secretSource === 'local_simulator' && !String(p.order_id).startsWith('order_SIM_')) {
      throw new ApiError('SIMULATOR_ORDER_REQUIRED', 'Local simulator events must reference an order_SIM_ order.', 403);
    }

    // Check whether payment belongs to a Razorpay subscription or a local one-time/fixed-term order.
    const { data: localOrder } = await admin
      .from('orders')
      .select('id, user_id, amount_paise, currency, status')
      .eq('razorpay_order_id', p.order_id)
      .maybeSingle();

    if (localOrder) {
      const isTestLike = isSimPayment || opts.secretSource === 'local_simulator';
      // Check duplicate: order ALREADY paid and a new distinct gateway payment ID captured against it -> auto-refund second charge only!
      if (localOrder.status === 'paid' || localOrder.status === 'partially_refunded') {
        const { data: knownPay } = await admin.from('payments').select('id').eq('razorpay_payment_id', p.id).maybeSingle();
        if (!knownPay) {
          const { data: newPay, error: pErr } = await admin.from('payments').insert({
            user_id: localOrder.user_id,
            order_id: localOrder.id,
            razorpay_payment_id: p.id,
            razorpay_order_id: p.order_id,
            method: p.method || null,
            status: 'captured',
            amount_paise: Number(p.amount ?? 0),
            currency: (p.currency || 'INR').toUpperCase(),
            is_test: isTestLike,
            gateway_created_at: isoFromEpoch(p.created_at),
            captured_at: gatewayTime,
          }).select('id').single();
          if (pErr) throw pErr;
          // Run refund once inline (gateway call + record_duplicate_payment_refund); enqueue durable retry only if inline attempt fails.
          const dupRes = await executeAutoRefundForPayment(newPay!.id as string, 'duplicate_charge').catch(() => ({ ok: false as const }));
          if (!dupRes.ok) {
            await admin.from('jobs').insert({ type: 'auto_refund_payment', payload: { paymentId: newPay!.id, reason: 'duplicate_charge' }, dedupe_key: `auto-refund-dup:${newPay!.id}`, priority: 5 }).then(() => undefined, () => undefined);
          }
          await admin.from('notifications').insert({ user_id: localOrder.user_id, type: 'duplicate_payment_refunded', title: 'Extra payment refunded automatically', body: 'We spotted a second charge on an order that was already unlocked, and refunded that extra charge automatically. Your original unlock stays active.', href: '/app/billing' });
          return { handled: true, detail: 'duplicate_charge_auto_refunded_original_kept' };
        }
      }
      const { error: capErr } = await admin.rpc('apply_payment_capture', {
        p_razorpay_payment_id: p.id,
        p_amount_paise: Number(p.amount ?? 0),
        p_currency: p.currency || 'INR',
        p_method: p.method || null,
        p_razorpay_order_id: p.order_id,
        p_gateway_created_at: isoFromEpoch(p.created_at),
        p_is_test: isSimPayment || opts.secretSource === 'local_simulator',
        p_status: 'captured',
        p_order_id: localOrder.id as string,
      });
      if (capErr) {
        const msg = String(capErr.message || 'CAPTURE_FAILED');
        await admin.from('audit_logs').insert({
          actor_id: null,
          actor_type: 'system',
          action: 'payment_capture_rejected',
          target_type: 'order',
          target_id: String(localOrder.id),
          metadata: { reason: msg, razorpayPaymentId: p.id, isTest: isSimPayment },
        });
        if (msg.includes('PAYMENT_AMOUNT_MISMATCH')) throw new ApiError('PAYMENT_AMOUNT_MISMATCH', 'Payment amount did not match the order. Entitlements were NOT activated and admin alert recorded.', 400);
        if (msg.includes('PAYMENT_NOT_CAPTURED')) throw new ApiError('PAYMENT_NOT_CAPTURED', 'Payment is not captured yet.', 400);
        throw new Error(msg.slice(0, 180));
      }
      return { handled: true, detail: 'payment_captured_applied' };
    }

    if (p.subscription_id) {
      // Subscription charge on Razorpay recurring mandate -> record payment, extend subscription & refresh credits, invoice.
      const { data: subRow } = await admin
        .from('subscriptions')
        .select('id, user_id, plan_id, current_period_end, plan:plans(billing_interval, entitlements, name)')
        .eq('razorpay_subscription_id', p.subscription_id)
        .maybeSingle();

      const sr = subRow as unknown as {
        id: string;
        user_id: string;
        plan_id: string;
        current_period_end: string | null;
        plan?: { billing_interval?: string | null; entitlements?: { lightCredits?: number; deepCredits?: number; name?: string }; name?: string } | null;
      } | null;

      if (!sr) return { handled: false, detail: 'UNLINKED_SUBSCRIPTION_PAYMENT_IGNORED' };
      const isYearly = sr.plan?.billing_interval === 'year';
      const nowMs = Date.now();
      const currentEndMs = sr.current_period_end ? Date.parse(sr.current_period_end) : nowMs;
      const startMs = Math.max(nowMs, Number.isFinite(currentEndMs) ? currentEndMs : nowMs);
      const nextEndIso = isYearly
        ? new Date(new Date(startMs).setFullYear(new Date(startMs).getFullYear() + 1)).toISOString()
        : new Date(new Date(startMs).setMonth(new Date(startMs).getMonth() + 1)).toISOString();

      const { data: insertedPay } = await admin.from('payments').upsert({
        user_id: sr.user_id,
        subscription_id: sr.id,
        razorpay_payment_id: p.id,
        razorpay_order_id: p.order_id,
        razorpay_subscription_id: p.subscription_id,
        method: p.method || null,
        status: 'captured',
        amount_paise: Number(p.amount ?? 0),
        currency: (p.currency || 'INR').toUpperCase(),
        is_test: isSimPayment,
        gateway_created_at: isoFromEpoch(p.created_at),
        captured_at: gatewayTime,
      }, { onConflict: 'razorpay_payment_id' }).select('id').maybeSingle();

      await admin.rpc('apply_subscription_state', {
        p_razorpay_subscription_id: p.subscription_id,
        p_status: 'active',
        p_current_period_start: new Date(startMs).toISOString(),
        p_current_period_end: nextEndIso,
        p_cancel_at_period_end: false,
        p_gateway_event_time: gatewayTime,
      });

      const ent = sr.plan?.entitlements ?? {};
      const periodKey = new Date().toISOString().slice(0, 7);
      if (typeof ent.lightCredits === 'number' && ent.lightCredits > 0) {
        await admin.rpc('refresh_user_credit_pool', { p_user_id: sr.user_id, p_pool: 'light', p_target: ent.lightCredits, p_period_key: `sub:${sr.id}:${periodKey}` });
      }
      if (typeof ent.deepCredits === 'number' && ent.deepCredits > 0) {
        await admin.rpc('refresh_user_credit_pool', { p_user_id: sr.user_id, p_pool: 'deep', p_target: ent.deepCredits, p_period_key: `sub:${sr.id}:${periodKey}` });
      }
      if (insertedPay?.id) {
        await admin.rpc('create_invoice_for_payment', { p_payment_id: insertedPay.id });
        await admin.from('jobs').insert({
          type: 'send_payment_email',
          payload: { paymentId: insertedPay.id },
          dedupe_key: `payment-email:${insertedPay.id}`,
          priority: 20,
        }).select('id').maybeSingle().then(() => undefined, () => undefined);
      }
      return { handled: true, detail: 'subscription_payment_applied' };
    }

    return { handled: false, detail: 'UNLINKED_ORDER_IGNORED' };
  }

  if (eventName === 'payment.authorized') {
    const p = body.payload?.payment?.entity;
    if (p?.order_id) {
      await admin.from('orders').update({ status: 'attempted', updated_at: new Date().toISOString() }).eq('razorpay_order_id', p.order_id).eq('status', 'created');
    }
    return { handled: true, detail: 'payment_authorized_recorded' };
  }

  if (eventName === 'payment.failed') {
    const p = body.payload?.payment?.entity;
    if (p?.order_id) {
      const { data: updated } = await admin.from('orders').update({ status: 'failed', updated_at: new Date().toISOString() })
        .eq('razorpay_order_id', p.order_id)
        .in('status', ['created', 'attempted'])
        .select('id, user_id')
        .maybeSingle();
      if (updated?.user_id) {
        await admin.from('notifications').insert({
          user_id: updated.user_id,
          type: 'payment_failed',
          title: 'Payment could not be completed',
          body: 'Your payment did not go through and no paid access was activated. You can try again from Pricing or Billing.',
          href: '/pricing',
        });
      }
    }
    return { handled: true, detail: 'payment_failed_recorded' };
  }

  if (eventName.startsWith('subscription.')) {
    const sub = body.payload?.subscription?.entity;
    const subId = sub?.id;
    if (!subId) throw new ApiError('INVALID_SUBSCRIPTION_EVENT', 'Subscription event missing subscription entity.', 400);
    const statusMap: Record<string, string> = {
      'subscription.activated': 'active',
      'subscription.charged': 'active',
      'subscription.resumed': 'active',
      'subscription.pending': 'pending',
      'subscription.halted': 'halted',
      'subscription.cancelled': 'cancelled',
      'subscription.completed': 'completed',
      'subscription.paused': 'paused',
      'subscription.expired': 'expired',
      'subscription.updated': 'active',
    };
    const mappedStatus = statusMap[eventName] ?? sub?.status ?? 'created';
    const cancelAtEnd = eventName === 'subscription.cancelled' ? true : (sub as Record<string, unknown> | undefined)?.cancel_at_period_end === true ? true : undefined;

    // Check local sub existence; ignore cleanly if never existed locally.
    const { data: exists } = await admin.from('subscriptions').select('id').eq('razorpay_subscription_id', subId).maybeSingle();
    if (!exists) return { handled: false, detail: 'SUBSCRIPTION_NOT_LOCAL_IGNORED' };

    await admin.rpc('apply_subscription_state', {
      p_razorpay_subscription_id: subId,
      p_status: mappedStatus,
      p_current_period_start: validIsoOrNull(sub?.current_start),
      p_current_period_end: validIsoOrNull(sub?.current_end) || validIsoOrNull(sub?.charge_at),
      p_cancel_at_period_end: cancelAtEnd ?? null,
      p_gateway_event_time: gatewayTime,
    });
    void planRenewalSummary;

    // Failed/late payment follow-ups Day 0, 1, 3 as durable jobs (handled by jobs runner).
    if (eventName === 'subscription.pending' || eventName === 'subscription.halted') {
      const dedupeBase = `dunning:${subId}:${body.created_at ?? Date.now()}`;
      await admin.from('jobs').insert([
        { type: 'dunning_email', payload: { subscriptionRazorpayId: subId, dayOffset: 0 }, dedupe_key: `${dedupeBase}:0`, priority: 30 },
        { type: 'dunning_email', payload: { subscriptionRazorpayId: subId, dayOffset: 1 }, dedupe_key: `${dedupeBase}:1`, run_at: new Date(Date.now() + 86400_000).toISOString(), priority: 30 },
        { type: 'dunning_email', payload: { subscriptionRazorpayId: subId, dayOffset: 3 }, dedupe_key: `${dedupeBase}:3`, run_at: new Date(Date.now() + 3 * 86400_000).toISOString(), priority: 30 },
      ]).select('id').then(() => undefined, () => undefined);
    }
    return { handled: true, detail: 'subscription_state_applied' };
  }

  if (eventName === 'refund.processed' || eventName === 'refund.updated' || eventName === 'refund.failed') {
    const r = body.payload?.refund?.entity;
    if (!r?.id || !r.payment_id) throw new ApiError('INVALID_REFUND_EVENT', 'Refund event missing refund or payment id.', 400);
    let st = 'processed';
    if (eventName === 'refund.failed' || r.status === 'failed') st = 'failed';
    else if (r.status && ['requested', 'approved', 'processing', 'processed', 'rejected', 'failed'].includes(r.status)) st = r.status;
    const { data: existingRef } = await admin.from('refunds').select('reason').eq('razorpay_refund_id', r.id).maybeSingle();
    if (existingRef?.reason && String(existingRef.reason).startsWith('Duplicate charge')) {
      const { data: dupPayRow } = await admin.from('payments').select('id').eq('razorpay_payment_id', r.payment_id).maybeSingle();
      if (dupPayRow) {
        await admin.rpc('record_duplicate_payment_refund', { p_payment_id: dupPayRow.id, p_razorpay_refund_id: r.id, p_amount_paise: Number(r.amount ?? 0), p_status: st === 'failed' ? 'approved' : (st === 'processed' ? 'processed' : st) });
        return { handled: true, detail: 'duplicate_refund_updated_original_kept' };
      }
    }
    const { error: refErr } = await admin.rpc('apply_refund_result', {
      p_razorpay_refund_id: r.id,
      p_razorpay_payment_id: r.payment_id,
      p_amount_paise: Number(r.amount ?? 0),
      p_status: st,
      p_refund_id: null,
      p_event_time: gatewayTime,
    });
    if (refErr) throw new Error(String(refErr.message).slice(0, 160));
    return { handled: true, detail: `refund_${st}` };
  }

  return { handled: false, detail: `EVENT_TYPE_IGNORED:${eventName.slice(0, 40)}` };
}

export async function processRawRazorpayWebhook(rawBody: string, signatureHeader: string | null, eventIdHeader?: string | null) {
  const admin = createAdminSupabaseClient();
  const secretInfo = resolveWebhookSecret();
  if (!secretInfo) {
    throw new ApiError('WEBHOOK_SECRET_NOT_CONFIGURED', 'Payment webhook secret is not configured. Configure RAZORPAY_WEBHOOK_SECRET before live payments. Nothing was processed.', 503);
  }
  if (!signatureHeader || !verifyWebhookSignature(rawBody, signatureHeader, secretInfo.secret)) {
    throw new ApiError('WEBHOOK_SIGNATURE_INVALID', 'Webhook signature verification failed. Nothing was processed.', 400);
  }

  let parsed: WebhookBody;
  try {
    parsed = JSON.parse(rawBody) as WebhookBody;
  } catch {
    throw new ApiError('INVALID_JSON', 'Webhook body must be valid JSON.', 422);
  }

  // Under local_simulator secret, reject non-simulator events immediately.
  if (secretInfo.source === 'local_simulator') {
    if (parsed.test_simulator !== true) {
      throw new ApiError('SIMULATOR_FLAG_REQUIRED', 'Unconfigured webhook secret mode only accepts test_simulator events.', 403);
    }
  } else {
    void getServerEnv;
  }

  const sha = createHash('sha256').update(rawBody).digest('hex');
  const eventId = (eventIdHeader && eventIdHeader.length <= 120 ? eventIdHeader : null) || `evt_${sha.slice(0, 40)}`;

  const pEntity = parsed.payload?.payment?.entity;
  const subEntity = parsed.payload?.subscription?.entity;
  const refEntity = parsed.payload?.refund?.entity;

  const { data: inserted, error: insErr } = await admin.from('payment_events').insert({
    event_id: eventId,
    event_type: parsed.event ?? 'unknown',
    razorpay_payment_id: pEntity?.id ?? refEntity?.payment_id ?? null,
    razorpay_order_id: pEntity?.order_id ?? parsed.payload?.order?.entity?.id ?? null,
    razorpay_subscription_id: subEntity?.id ?? pEntity?.subscription_id ?? null,
    gateway_created_at: isoFromEpoch(parsed.created_at),
    payload: parsed as never,
    signature_verified: true,
    status: 'processing',
    attempts: 1,
  }).select('id').maybeSingle();

  let rowId: string | null = inserted?.id ?? null;
  if (insErr) {
    if (String(insErr.code) === '23505' || String(insErr.message).includes('duplicate')) {
      const { data: existing } = await admin.from('payment_events').select('id, status').eq('event_id', eventId).maybeSingle();
      if (existing && (existing.status === 'processed' || existing.status === 'ignored')) {
        return { status: 200, body: { received: true, duplicate: true, status: existing.status } };
      }
      rowId = existing?.id ?? null;
      if (existing?.status === 'processing') {
        // Already being handled concurrently — acknowledge 200 idempotently (SQL functions are idempotent anyway).
        return { status: 200, body: { received: true, duplicate: true } };
      }
    } else {
      throw insErr;
    }
  }

  try {
    const result = await handleVerifiedRazorpayEvent(parsed, { secretSource: secretInfo.source });
    if (rowId) {
      await admin.from('payment_events').update({
        status: result.handled ? 'processed' : 'ignored',
        processed_at: new Date().toISOString(),
        error_code: result.handled ? null : result.detail.slice(0, 80),
        updated_at: new Date().toISOString(),
      }).eq('id', rowId);
    }
    return { status: 200, body: { received: true, ...result } };
  } catch (err) {
    const code = err instanceof ApiError ? err.code : (err instanceof Error ? err.message.slice(0, 60) : 'PROCESSING_ERROR');
    if (rowId) {
      await admin.from('payment_events').update({
        status: err instanceof ApiError && err.status < 500 ? 'failed' : 'queued',
        next_attempt_at: new Date(Date.now() + 60_000).toISOString(),
        error_code: code,
        updated_at: new Date().toISOString(),
      }).eq('id', rowId);
    }
    if (err instanceof ApiError) throw err;
    throw new ApiError('WEBHOOK_PROCESSING_FAILED', 'Could not process webhook right now.', 500);
  }
}
