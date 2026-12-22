import { z } from 'zod';
import { requireVerifiedEmailForPurchase } from '@/lib/auth';
import { ApiError, getRequestId, jsonError, jsonOk, parseJsonBody, requireIdempotencyKey } from '@/lib/api';
import { getPlanByCode } from '@/lib/settings';
import { createAdminSupabaseClient } from '@/lib/supabase/server';
import { planAutoPayAvailable, getRazorpayInstance, isRazorpayLiveConfigured } from '@/lib/billing/checkout';
import { loadPlanTermsInfo } from '@/lib/billing/checkout';
import { createOrderForUser } from '@/lib/billing/create-order';

export const dynamic = 'force-dynamic';

const schema = z.object({
  productCode: z.string().trim().min(2).max(60),
  coupon: z.string().trim().max(50).optional().nullable(),
});

export async function POST(request: Request) {
  const requestId = getRequestId(request);
  try {
    const user = await requireVerifiedEmailForPurchase();
    const key = requireIdempotencyKey(request);
    const body = await parseJsonBody(request, schema);
    const plan = await getPlanByCode(body.productCode);
    if (!plan || !plan.active || plan.kind !== 'subscription') {
      throw new ApiError('PLAN_NOT_SUBSCRIPTION', 'Choose an active subscription/pass plan for this checkout.', 422);
    }
    const autopayFlag = (await import('@/lib/settings')).isFeatureEnabled('subscriptions_autopay_enabled', false);
    const flagOn = await autopayFlag;
    const terms = await loadPlanTermsInfo(plan, { autopayFlag: flagOn });

    // PRD 21.2 & IMPL_PLAN §2.4: if AutoPay mandate isn't approved/configured, transparently sell non-renewing fixed-term pass.
    if (!planAutoPayAvailable(plan, flagOn)) {
      const orderRes = await createOrderForUser({ user, plan, couponCode: body.coupon ?? null, idempotencyKey: key });
      return jsonOk({
        ...orderRes,
        mode: 'fixed_term_pass',
        notice: `AutoPay recurring subscriptions are not enabled for this plan yet (${!isRazorpayLiveConfigured() ? 'Razorpay keys are not configured — local test simulator mode' : !plan.razorpay_plan_id ? 'Razorpay subscription plan ID is not set' : 'AutoPay flag is off'}). We are selling you a transparent non-renewing ${terms.fixedTermDays}-day pass instead — it will NEVER auto-debit.`,
      }, { status: 201 });
    }

    // Live Razorpay AutoPay subscription mandate.
    const instance = getRazorpayInstance()!;
    const interval = plan.billing_interval === 'year' ? 'year' : 'month';
    const totalCount = interval === 'year' ? 1 : 12;
    const rzpSub = (await instance.subscriptions.create({
      plan_id: plan.razorpay_plan_id!,
      total_count: totalCount,
      quantity: 1,
      customer_notify: 1,
      notes: { userId: user.id, planCode: plan.code },
    } as never)) as unknown as { id: string; status?: string };

    const end = new Date();
    if (interval === 'year') end.setFullYear(end.getFullYear() + 1);
    else end.setMonth(end.getMonth() + 1);

    const admin = createAdminSupabaseClient();
    const { data: localSub, error: sErr } = await admin.from('subscriptions').insert({
      user_id: user.id,
      plan_id: plan.id,
      provider_mode: 'razorpay',
      razorpay_subscription_id: rzpSub.id,
      status: 'created',
      current_period_start: new Date().toISOString(),
      current_period_end: end.toISOString(),
      cancel_at_period_end: false,
      metadata: { interval, idempotencyKey: key, userDbId: user.id },
    }).select('id').single();
    if (sErr) throw sErr;

    return jsonOk({
      mode: 'razorpay_subscription',
      subscriptionId: localSub!.id,
      razorpaySubscriptionId: rzpSub.id,
      keyId: process.env.RAZORPAY_KEY_ID || null,
      amount: plan.price_paise,
      currency: plan.currency || 'INR',
      planCode: plan.code,
      planName: plan.name,
      isTest: false,
      termsLine: terms.termsLine,
      renewalLabel: terms.renewalShort,
    }, { status: 201 });
  } catch (err) {
    return jsonError(err, requestId);
  }
}
