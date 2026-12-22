import { z } from 'zod';
import { requireUser, writeAuditLog } from '@/lib/auth';
import { ApiError, getRequestId, jsonError, jsonOk, parseJsonBody } from '@/lib/api';
import { createAdminSupabaseClient, createServerSupabaseClient } from '@/lib/supabase/server';
import { decideRefundEligibility, type RefundReasonType } from '@/lib/billing/payment-policy';
import { createGatewayRefund } from '@/lib/billing/checkout';
import { formatPaiseInr } from '@/lib/billing/pricing';

export const dynamic = 'force-dynamic';

const schema = z.object({
  paymentId: z.string().uuid(),
  reasonType: z.enum(['nothing_downloaded', 'duplicate', 'technical_failure', 'other']),
  reason: z.string().trim().min(10).max(900),
});

export async function POST(request: Request) {
  const requestId = getRequestId(request);
  try {
    const user = await requireUser({ allowAnonymous: false });
    const body = await parseJsonBody(request, schema);
    const sb = await createServerSupabaseClient();
    const admin = createAdminSupabaseClient();

    const { data: payment } = await sb
      .from('payments')
      .select('id, order_id, user_id, razorpay_payment_id, amount_paise, refunded_amount_paise, status, captured_at, is_test')
      .eq('id', body.paymentId)
      .eq('user_id', user.id)
      .maybeSingle();
    if (!payment) throw new ApiError('PAYMENT_NOT_FOUND', 'We could not find that payment in your account.', 404);

    let downloadedAt: string | null = null;
    if (payment.order_id) {
      const { data: ord } = await admin.from('orders').select('downloaded_at').eq('id', payment.order_id).maybeSingle();
      downloadedAt = ord?.downloaded_at ?? null;
    }

    // Check for an already-open manual refund on this payment so we don't double-open tickets.
    const { data: openRefund } = await admin
      .from('refunds')
      .select('id, status, amount_paise')
      .eq('payment_id', payment.id)
      .in('status', ['requested', 'approved', 'processing'])
      .limit(1)
      .maybeSingle();
    if (openRefund) {
      throw new ApiError('REFUND_ALREADY_IN_PROGRESS', `A refund of ${formatPaiseInr(openRefund.amount_paise)} is already being reviewed or processed on this payment.`, 409);
    }

    // Verify on the server whether this payment is genuinely an EXTRA capture on an already-paid order
    // (index 0 is the original purchase; never let someone self-select 'duplicate' to bypass the 7-day rule).
    let isDuplicateCharge = false;
    if (body.reasonType === 'duplicate' && payment.order_id) {
      const { data: paidOnOrder } = await admin
        .from('payments')
        .select('id, captured_at, created_at')
        .eq('order_id', payment.order_id)
        .in('status', ['captured', 'partially_refunded']);
      const sorted = (paidOnOrder ?? []).slice().sort((a, b) => {
        const ta = Date.parse(String(a.captured_at ?? a.created_at));
        const tb = Date.parse(String(b.captured_at ?? b.created_at));
        return ta - tb || String(a.id).localeCompare(String(b.id));
      });
      const myIndex = sorted.findIndex((p) => String(p.id) === String(payment.id));
      isDuplicateCharge = myIndex > 0;
    }

    const decision = decideRefundEligibility({
      paymentStatus: payment.status,
      amountPaise: payment.amount_paise,
      alreadyRefundedPaise: payment.refunded_amount_paise ?? 0,
      capturedAt: payment.captured_at,
      orderDownloadedAt: downloadedAt,
      reasonType: body.reasonType as RefundReasonType,
      isDuplicateCharge,
    });

    if (decision.outcome === 'not_refundable') {
      throw new ApiError(decision.reasonCode, decision.explanation, 422);
    }

    if (decision.outcome === 'manual_review') {
      const { data: refRow, error: rErr } = await admin.from('refunds').insert({
        payment_id: payment.id,
        order_id: payment.order_id,
        user_id: user.id,
        amount_paise: decision.refundablePaise,
        reason: `${body.reason} [reason type: ${body.reasonType}]`.slice(0, 950),
        status: 'requested',
        auto_approved: false,
        actor_id: null,
      }).select('id').single();
      if (rErr) throw rErr;

      const { data: ticket } = await admin.from('support_tickets').insert({
        user_id: user.id,
        contact_email: user.email,
        name: user.name || 'Account holder',
        category: 'refund',
        subject: `Refund request — payment ${payment.id.slice(0, 8)}`.slice(0, 155),
        message: `Refund request for ${formatPaiseInr(decision.refundablePaise)} (reason: ${body.reasonType}).\n\n${body.reason}`.slice(0, 3900),
        status: 'open',
        priority: body.reasonType === 'duplicate' ? 'high' : 'normal',
      }).select('id').maybeSingle();

      await writeAuditLog({
        actorId: user.id,
        actorType: 'user',
        action: 'refund_requested_manual_review',
        targetType: 'refund',
        targetId: refRow!.id,
        metadata: { amountPaise: decision.refundablePaise, reasonType: body.reasonType },
        requestId,
      });

      return jsonOk({
        ok: true,
        outcome: 'manual_review',
        refundId: refRow!.id,
        ticketId: ticket?.id ?? null,
        amountLabel: formatPaiseInr(decision.refundablePaise),
        message: `${decision.explanation} Your refund request is in our admin queue — track status from Billing.`,
      }, { status: 201 });
    }

    // Auto-approve branch — split duplicate captures (keep original unlock) from 7-day undownloaded refunds (revoke order grants).
    if (decision.reasonCode === 'DUPLICATE_AUTO') {
      try {
        const gateway = await createGatewayRefund({
          paymentDbId: payment.id,
          razorpayPaymentId: payment.razorpay_payment_id,
          amountPaise: decision.refundablePaise,
          reason: 'DUPLICATE_AUTO',
          isTestPayment: Boolean(payment.is_test),
        });
        const { error: dupErr } = await admin.rpc('record_duplicate_payment_refund', {
          p_payment_id: payment.id,
          p_razorpay_refund_id: gateway.razorpayRefundId,
          p_amount_paise: decision.refundablePaise,
          p_status: gateway.status,
        });
        if (dupErr) throw dupErr;

        const { data: dRef } = await admin.from('refunds').select('id').eq('razorpay_refund_id', gateway.razorpayRefundId).maybeSingle();
        await admin.from('notifications').insert({
          user_id: user.id,
          type: 'refund_processed',
          title: `Duplicate charge refund of ${formatPaiseInr(decision.refundablePaise)} approved`,
          body: `The extra duplicate charge of ${formatPaiseInr(decision.refundablePaise)} was refunded. Your original order unlock remains active.`,
          href: '/app/billing',
        });
        await writeAuditLog({
          actorId: user.id,
          actorType: 'user',
          action: 'duplicate_refund_auto_approved_keeps_unlock',
          targetType: 'refund',
          targetId: dRef?.id ?? null,
          metadata: { amountPaise: decision.refundablePaise, isTest: gateway.isTest, gatewayRefundId: gateway.razorpayRefundId },
          requestId,
        });
        return jsonOk({
          ok: true,
          outcome: 'processed',
          duplicateKeptUnlock: true,
          refundId: dRef?.id ?? null,
          isTest: gateway.isTest,
          amountLabel: formatPaiseInr(decision.refundablePaise),
          message: gateway.isTest
            ? `Duplicate charge test refund completed (${formatPaiseInr(decision.refundablePaise)}, is_test=true — no real money moved). Your original order unlock stays active.`
            : `Duplicate charge of ${formatPaiseInr(decision.refundablePaise)} refunded. Your original order unlock stays active.`,
        }, { status: 201 });
      } catch {
        throw new ApiError('REFUND_GATEWAY_FAILED', 'We could not complete the duplicate refund at the payment gateway. Please try again shortly or contact support.', 502);
      }
    }

    // 7-day undownloaded refund branch (revokes entitlements from that order).
    const { data: refRow, error: insErr } = await admin.from('refunds').insert({
      payment_id: payment.id,
      order_id: payment.order_id,
      user_id: user.id,
      amount_paise: decision.refundablePaise,
      reason: `${body.reason} (policy: ${decision.reasonCode})`.slice(0, 950),
      status: 'approved',
      auto_approved: true,
      actor_id: user.id,
      decided_at: new Date().toISOString(),
    }).select('id').single();
    if (insErr) throw insErr;

    try {
      const gateway = await createGatewayRefund({
        paymentDbId: payment.id,
        razorpayPaymentId: payment.razorpay_payment_id,
        amountPaise: decision.refundablePaise,
        reason: decision.reasonCode,
        isTestPayment: Boolean(payment.is_test),
      });

      const { error: rpcErr } = await admin.rpc('apply_refund_result', {
        p_razorpay_refund_id: gateway.razorpayRefundId,
        p_razorpay_payment_id: payment.razorpay_payment_id,
        p_amount_paise: decision.refundablePaise,
        p_status: gateway.status,
        p_refund_id: refRow!.id,
        p_event_time: new Date().toISOString(),
      });
      if (rpcErr) throw rpcErr;

      await admin.from('refunds').update({ auto_approved: true }).eq('id', refRow!.id);

      await admin.from('notifications').insert({
        user_id: user.id,
        type: 'refund_processed',
        title: `Refund of ${formatPaiseInr(decision.refundablePaise)} approved`,
        body: gateway.isTest
          ? `Test simulator refund recorded (${formatPaiseInr(decision.refundablePaise)}). In test mode no real money moved. Entitlements from the refunded order were revoked.`
          : `Your refund of ${formatPaiseInr(decision.refundablePaise)} has been processed with our payment gateway. Entitlements for the refunded order were revoked.`,
        href: '/app/billing',
      });

      await writeAuditLog({
        actorId: user.id,
        actorType: 'user',
        action: 'refund_auto_approved_and_processed',
        targetType: 'refund',
        targetId: refRow!.id,
        metadata: { amountPaise: decision.refundablePaise, reasonCode: decision.reasonCode, gatewayRefundId: gateway.razorpayRefundId, isTest: gateway.isTest },
        requestId,
      });

      return jsonOk({
        ok: true,
        outcome: 'processed',
        refundId: refRow!.id,
        isTest: gateway.isTest,
        amountLabel: formatPaiseInr(decision.refundablePaise),
        message: gateway.isTest
          ? `Test refund completed (${formatPaiseInr(decision.refundablePaise)}, is_test=true — no real money moved). Entitlements from that refunded order were revoked.`
          : `Refund of ${formatPaiseInr(decision.refundablePaise)} sent to your bank via payment gateway. Entitlements from that order were revoked.`,
      }, { status: 201 });
    } catch {
      await admin.from('refunds').update({ status: 'failed', failure_reason_code: 'GATEWAY_REFUND_ERROR' }).eq('id', refRow!.id);
      throw new ApiError('REFUND_GATEWAY_FAILED', 'We could not reach the payment gateway to process the refund. Nothing extra was refunded — please try again in a moment.', 502);
    }
  } catch (err) {
    return jsonError(err, requestId);
  }
}
