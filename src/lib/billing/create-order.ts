import 'server-only';
import crypto from 'node:crypto';
import type { AppUser } from '@/lib/auth';
import type { PlanRow } from '@/lib/settings';
import { isFeatureEnabled } from '@/lib/settings';
import { createAdminSupabaseClient, createServerSupabaseClient } from '@/lib/supabase/server';
import { ApiError } from '@/lib/api';
import { evaluatePurchaseGate } from '@/lib/billing/payment-policy';
import { loadPlanTermsInfo, isRazorpayLiveConfigured, isTestSimulatorAllowed, getRazorpayInstance, getMinimumPayablePaise } from '@/lib/billing/checkout';
import { fetchOwnResumeRow } from '@/lib/server-resumes';

export interface CreatedOrderResult {
  orderId: string;
  razorpayOrderId: string;
  gatewayMode: 'razorpay' | 'simulator';
  isTest: boolean;
  subtotalPaise: number;
  discountPaise: number;
  amountPaise: number;
  currency: string;
  checkoutKind: 'one_time' | 'fixed_term';
  planCode: string;
  planName: string;
  resumeId: string | null;
  termsLine: string;
  renewalLabel: string;
  keyId: string | null;
  couponApplied?: { code: string; discountPaise: number } | null;
}

export async function createOrderForUser(input: {
  user: AppUser;
  plan: PlanRow;
  couponCode?: string | null;
  resumeId?: string | null;
  idempotencyKey: string;
}): Promise<CreatedOrderResult> {
  const { user, plan, idempotencyKey } = input;
  const admin = createAdminSupabaseClient();
  const paymentsFlag = await isFeatureEnabled('payments_enabled', true);

  const gate = evaluatePurchaseGate({
    planKind: plan.kind,
    planPricePaise: plan.price_paise,
    planCode: plan.code,
    hasEmail: Boolean(user.email),
    emailVerified: user.emailVerified,
    isAnonymous: user.isAnonymous,
    paymentsFlagEnabled: paymentsFlag,
    minimumPayablePaise: await getMinimumPayablePaise(),
  });
  if (!gate.allowed) {
    throw new ApiError(gate.code, gate.message, gate.status);
  }

  const info = await loadPlanTermsInfo(plan);
  const checkoutKind: 'one_time' | 'fixed_term' = info.checkoutKind === 'fixed_term' ? 'fixed_term' : 'one_time';
  const accessDays = checkoutKind === 'fixed_term' ? info.fixedTermDays : null;

  // Verify resume ownership when provided (mandatory for resume-scoped grants!).
  let resumeId = input.resumeId ?? null;
  if (resumeId !== null && !resumeId) resumeId = null;
  if (info.needsResumeId && !resumeId) {
    throw new ApiError('RESUME_REQUIRED_FOR_UNLOCK', 'Choose which of your resumes to unlock. This plan grants lifetime PDF and DOCX downloads for that specific resume.', 422);
  }
  if (resumeId) {
    const sb = await createServerSupabaseClient();
    const own = await fetchOwnResumeRow(sb, user.id, resumeId);
    if (!own) throw new ApiError('RESUME_NOT_FOUND', 'We could not find that resume in your account — choose one of your own resumes.', 404);
  }

  // Check existing order by (user_id, idempotency_key) first.
  const { data: existing } = await admin
    .from('orders')
    .select('id, plan_id, subtotal_paise, discount_paise, amount_paise, currency, status, razorpay_order_id, resume_id, checkout_kind')
    .eq('user_id', user.id)
    .eq('idempotency_key', idempotencyKey.slice(0, 120))
    .maybeSingle();

  type LocalOrderRow = {
    id: string; plan_id: string | null; subtotal_paise: number; discount_paise: number; amount_paise: number;
    currency: string; status: string; razorpay_order_id: string | null; resume_id: string | null; checkout_kind: 'one_time' | 'fixed_term';
  };
  let orderRow: LocalOrderRow | null = existing ? (existing as unknown as LocalOrderRow) : null;

  if (orderRow) {
    if (orderRow.plan_id !== plan.id || (orderRow.resume_id ?? null) !== resumeId) {
      throw new ApiError('IDEMPOTENCY_REUSED', 'This Idempotency-Key was already used for a different order. Refresh the page to start a new checkout.', 409);
    }
    if (orderRow.status !== 'created' && orderRow.status !== 'attempted') {
      throw new ApiError('ORDER_ALREADY_CLOSED', `That order is already ${orderRow.status}. Start a fresh checkout for a new order.`, 409);
    }
    if (orderRow.razorpay_order_id) {
      return buildResult({
        orderId: orderRow.id,
        rzpOrderId: orderRow.razorpay_order_id,
        subtotalPaise: orderRow.subtotal_paise,
        discountPaise: orderRow.discount_paise,
        amountPaise: orderRow.amount_paise,
        currency: orderRow.currency,
        checkoutKind: orderRow.checkout_kind,
        info,
        plan,
        resumeId: orderRow.resume_id,
      });
    }
  }

  if (!orderRow) {
    const receipt = `qg_${crypto.randomBytes(10).toString('hex')}`;
    const insertPayload = {
      user_id: user.id,
      plan_id: plan.id,
      receipt,
      subtotal_paise: plan.price_paise,
      discount_paise: 0,
      amount_paise: plan.price_paise,
      currency: (plan.currency || 'INR').toUpperCase(),
      resume_id: resumeId,
      checkout_kind: checkoutKind,
      access_days: accessDays,
      entitlements_snapshot: plan.entitlements ?? {},
      status: 'created',
      idempotency_key: idempotencyKey.slice(0, 120),
      metadata: {
        planCode: plan.code,
        info: info.termsLine,
        simulatedEnvironment: !isRazorpayLiveConfigured(),
      },
    };
    const { data: inserted, error: insErr } = await admin.from('orders').insert(insertPayload).select('id, plan_id, subtotal_paise, discount_paise, amount_paise, currency, status, razorpay_order_id, resume_id, checkout_kind').single();
    if (insErr) {
      // Race on unique idempotency key -> fetch winning row.
      const { data: raced } = await admin.from('orders').select('id, plan_id, subtotal_paise, discount_paise, amount_paise, currency, status, razorpay_order_id, resume_id, checkout_kind')
        .eq('user_id', user.id).eq('idempotency_key', idempotencyKey.slice(0, 120)).maybeSingle();
      if (!raced) throw insErr;
      orderRow = raced as unknown as LocalOrderRow;
    } else {
      orderRow = inserted as unknown as LocalOrderRow;
    }
  }

  if (!orderRow) throw new ApiError('ORDER_CREATE_FAILED', 'Could not create an order right now.', 500);
  let subtotalPaise = orderRow.subtotal_paise;
  let discountPaise = orderRow.discount_paise;
  let amountPaise = orderRow.amount_paise;

  const couponCode = input.couponCode?.trim().toUpperCase();
  if (couponCode) {
    const { data: couponRes, error: cpErr } = await admin.rpc('reserve_coupon_discount', {
      p_order_id: orderRow.id,
      p_code: couponCode,
    });
    if (cpErr) {
      const msg = String(cpErr.message || '');
      const friendly: Record<string, { code: string; msg: string }> = {
        COUPON_INVALID: { code: 'COUPON_INVALID', msg: 'That coupon code does not exist.' },
        COUPON_EXPIRED_OR_INACTIVE: { code: 'COUPON_EXPIRED_OR_INACTIVE', msg: 'That coupon has expired or is not active.' },
        COUPON_MINIMUM_NOT_MET: { code: 'COUPON_MINIMUM_NOT_MET', msg: 'Your order total is below this coupon’s minimum order value.' },
        COUPON_LIMIT_REACHED: { code: 'COUPON_LIMIT_REACHED', msg: 'This coupon’s usage limit has been reached (or you already used it).' },
        COUPON_NOT_APPLICABLE: { code: 'COUPON_NOT_APPLICABLE', msg: 'This coupon cannot be used on the selected plan.' },
        ANOTHER_COUPON_APPLIED: { code: 'ANOTHER_COUPON_APPLIED', msg: 'Another coupon is already applied to this order.' },
      };
      for (const [k, v] of Object.entries(friendly)) {
        if (msg.includes(k)) throw new ApiError(v.code, v.msg, 422);
      }
      throw new ApiError('COUPON_UNAVAILABLE', 'That coupon could not be applied right now.', 422);
    }
    const cr = couponRes as { subtotalPaise: number; discountPaise: number; amountPaise: number; code: string };
    subtotalPaise = cr.subtotalPaise;
    discountPaise = cr.discountPaise;
    amountPaise = cr.amountPaise;
  }

  let rzpOrderId = orderRow.razorpay_order_id;
  let gatewayMode: 'razorpay' | 'simulator' = 'razorpay';
  if (!rzpOrderId) {
    if (isRazorpayLiveConfigured()) {
      const instance = getRazorpayInstance()!;
      const rzpOrder = (await instance.orders.create({
        amount: amountPaise,
        currency: (orderRow.currency || 'INR').toUpperCase(),
        receipt: `rcpt_${crypto.randomBytes(8).toString('hex')}`.slice(0, 40),
        notes: { orderId: orderRow.id, planCode: plan.code, userId: user.id },
      })) as unknown as { id: string };
      rzpOrderId = rzpOrder.id;
      gatewayMode = 'razorpay';
    } else if (isTestSimulatorAllowed()) {
      rzpOrderId = `order_SIM_${crypto.randomBytes(10).toString('hex')}`;
      gatewayMode = 'simulator';
    } else {
      throw new ApiError('PAYMENT_PROVIDER_NOT_CONFIGURED', 'Online payments are not live yet because Razorpay keys are not configured. Nothing has been charged.', 503);
    }

    const { error: upErr } = await admin.from('orders').update({
      razorpay_order_id: rzpOrderId,
      subtotal_paise: subtotalPaise,
      discount_paise: discountPaise,
      amount_paise: amountPaise,
      gateway_created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    }).eq('id', orderRow.id).eq('status', 'created');
    if (upErr) throw upErr;
  } else {
    gatewayMode = rzpOrderId.startsWith('order_SIM_') ? 'simulator' : 'razorpay';
  }

  return buildResult({
    orderId: orderRow.id,
    rzpOrderId,
    subtotalPaise,
    discountPaise,
    amountPaise,
    currency: orderRow.currency,
    checkoutKind,
    info,
    plan,
    resumeId: orderRow.resume_id,
    gatewayMode,
  });
}

function buildResult(x: {
  orderId: string;
  rzpOrderId: string;
  subtotalPaise: number;
  discountPaise: number;
  amountPaise: number;
  currency: string;
  checkoutKind: 'one_time' | 'fixed_term';
  info: Awaited<ReturnType<typeof loadPlanTermsInfo>>;
  plan: PlanRow;
  resumeId: string | null;
  gatewayMode?: 'razorpay' | 'simulator';
}): CreatedOrderResult {
  const mode = x.gatewayMode ?? (x.rzpOrderId.startsWith('order_SIM_') ? 'simulator' : 'razorpay');
  return {
    orderId: x.orderId,
    razorpayOrderId: x.rzpOrderId,
    gatewayMode: mode,
    isTest: mode === 'simulator',
    subtotalPaise: x.subtotalPaise,
    discountPaise: x.discountPaise,
    amountPaise: x.amountPaise,
    currency: x.currency || 'INR',
    checkoutKind: x.checkoutKind,
    planCode: x.info.code,
    planName: x.plan.name,
    resumeId: x.resumeId,
    termsLine: x.info.termsLine,
    renewalLabel: x.info.renewalShort,
    keyId: mode === 'razorpay' ? (process.env.RAZORPAY_KEY_ID || null) : null,
  };
}
