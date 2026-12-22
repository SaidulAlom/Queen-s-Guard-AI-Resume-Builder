import 'server-only';
import Razorpay from 'razorpay';
import crypto from 'node:crypto';
import { getServerEnv, getPublicEnv } from '@/lib/env';
import { getAppSettingValue, isFeatureEnabled, type PlanRow } from '@/lib/settings';
import { createAdminSupabaseClient } from '@/lib/supabase/server';
import { computeHmacHex } from '@/lib/billing/payment-policy';
import { planRenewalSummary, formatPaiseInr } from '@/lib/billing/pricing';

export function isRazorpayLiveConfigured(): boolean {
  const env = getServerEnv();
  return Boolean(env.razorpayKeyId && env.razorpayKeySecret);
}

/** Simulator is ONLY available when Razorpay live keys are absent and environment is local/test. */
export function isTestSimulatorAllowed(): boolean {
  if (isRazorpayLiveConfigured()) return false;
  return getPublicEnv().runtimeEnv === 'test' || process.env.NODE_ENV !== 'production';
}

export function getRazorpayInstance(): Razorpay | null {
  const env = getServerEnv();
  if (!env.razorpayKeyId || !env.razorpayKeySecret) return null;
  return new Razorpay({ key_id: env.razorpayKeyId, key_secret: env.razorpayKeySecret });
}

/**
 * Webhook secret policy:
 * - If RAZORPAY_WEBHOOK_SECRET is set, ONLY that secret verifies live webhooks.
 * - Otherwise, when and only when the local test simulator is allowed, a derived local-only secret verifies simulator events
 *   that ALSO carry `test_simulator: true` (never accepted for live-looking IDs).
 */
export function resolveWebhookSecret(): { secret: string; source: 'razorpay' | 'local_simulator' } | null {
  const env = getServerEnv();
  if (env.razorpayWebhookSecret) return { secret: env.razorpayWebhookSecret, source: 'razorpay' };
  if (!isTestSimulatorAllowed()) return null;
  const derived = computeHmacHex('qg-local-simulator-webhook-secret-v1', env.localStorageSigningSecret || 'qg-local-secret');
  return { secret: derived, source: 'local_simulator' };
}

export function localSimulatorSecret(): string {
  const env = getServerEnv();
  return computeHmacHex('qg-local-simulator-webhook-secret-v1', env.localStorageSigningSecret || 'qg-local-secret');
}

export function planAutoPayAvailable(plan: PlanRow, autopayFlag: boolean): boolean {
  return Boolean(autopayFlag && plan.kind === 'subscription' && plan.razorpay_plan_id && isRazorpayLiveConfigured());
}

export interface PlanTermsInfo {
  code: string;
  name: string;
  kind: PlanRow['kind'];
  pricePaise: number;
  priceLabel: string;
  currency: string;
  priceUnitLabel: string;
  renewalShort: string;
  renewalDetail: string;
  termsLine: string;
  autoRenews: boolean;
  checkoutKind: 'free' | 'one_time' | 'fixed_term' | 'subscription';
  fixedTermDays: number | null;
  needsResumeId: boolean;
  features: string[];
  resumeLimit: number | null;
  lightCredits: number;
  deepCredits: number;
  scopeNote: string;
}

export async function loadPlanTermsInfo(plan: PlanRow, opts?: { autopayFlag?: boolean }): Promise<PlanTermsInfo> {
  const autopayFlag = opts?.autopayFlag ?? (await isFeatureEnabled('subscriptions_autopay_enabled', false));
  const isAutoPay = planAutoPayAvailable(plan, autopayFlag);
  const fixedTermDays = plan.kind === 'subscription' && !isAutoPay
    ? plan.duration_days ?? (plan.billing_interval === 'year' ? 365 : 30)
    : null;
  const renewal = planRenewalSummary({
    kind: plan.kind,
    billingInterval: plan.billing_interval,
    durationDays: plan.duration_days,
    isFixedTerm: Boolean(fixedTermDays),
  });

  const checkoutKind: PlanTermsInfo['checkoutKind'] =
    plan.kind === 'free' || plan.price_paise <= 0 ? 'free' : plan.kind === 'one_time' ? 'one_time' : isAutoPay ? 'subscription' : 'fixed_term';

  const priceUnitLabel =
    plan.kind === 'free'
      ? 'forever'
      : plan.kind === 'one_time'
        ? 'one-time payment'
        : isAutoPay
          ? (plan.billing_interval === 'year' ? 'per year' : 'per month')
          : `one-time for ${fixedTermDays}-day pass`;

  const scopeNote =
    plan.entitlements?.scope === 'resume'
      ? 'Unlocks lifetime PDF & DOCX downloads of ONE chosen resume plus the 30-day extras below.'
      : plan.kind === 'subscription'
        ? `Covers your account for ${fixedTermDays ? `${fixedTermDays} days` : (plan.billing_interval === 'year' ? '1 year' : '1 month')}.`
        : 'Free forever — no payment method needed.';

  const ent = plan.entitlements ?? {};
  const grants = Array.isArray(ent.grants) ? ent.grants : [];
  const needsResumeId = grants.some((g) => g.scope === 'resume');

  return {
    code: plan.code,
    name: plan.name,
    kind: plan.kind,
    pricePaise: plan.price_paise,
    priceLabel: formatPaiseInr(plan.price_paise),
    currency: plan.currency || 'INR',
    priceUnitLabel,
    renewalShort: renewal.short,
    renewalDetail: renewal.detail,
    termsLine: `${renewal.short}. ${renewal.detail}`,
    autoRenews: renewal.autoRenews,
    checkoutKind,
    fixedTermDays,
    needsResumeId,
    features: Array.isArray(plan.features) ? plan.features : [],
    resumeLimit: typeof ent.resumeLimit === 'number' ? ent.resumeLimit : null,
    lightCredits: typeof ent.lightCredits === 'number' ? ent.lightCredits : 0,
    deepCredits: typeof ent.deepCredits === 'number' ? ent.deepCredits : 0,
    scopeNote,
  };
}

export async function loadAllActivePlanTerms(): Promise<PlanTermsInfo[]> {
  const { getPlansFromDb } = await import('@/lib/settings');
  const plans = await getPlansFromDb(false);
  const autopayFlag = await isFeatureEnabled('subscriptions_autopay_enabled', false);
  return Promise.all(plans.map((p) => loadPlanTermsInfo(p, { autopayFlag })));
}

export function computeBillingMinPayablePaise(billing: { minimumPayablePaise?: number }): number {
  return typeof billing.minimumPayablePaise === 'number' && billing.minimumPayablePaise >= 100 ? billing.minimumPayablePaise : 4900;
}

export async function getMinimumPayablePaise(): Promise<number> {
  const s = await getAppSettingValue<{ minimumPayablePaise?: number }>('billing', { minimumPayablePaise: 4900 });
  return computeBillingMinPayablePaise(s);
}

/** Refunds via Razorpay API when live configured; otherwise produces a clearly-labelled simulator refund reference. */
export async function createGatewayRefund(input: {
  paymentDbId: string;
  razorpayPaymentId: string;
  amountPaise: number;
  reason: string;
  isTestPayment: boolean;
}): Promise<{ razorpayRefundId: string; status: 'processed' | 'processing'; isTest: boolean }> {
  const admin = createAdminSupabaseClient();
  const instance = getRazorpayInstance();
  if (instance && !input.razorpayPaymentId.startsWith('pay_SIM_')) {
    const r = (await instance.payments.refund(input.razorpayPaymentId, {
      amount: input.amountPaise,
      speed: 'normal',
      notes: { paymentDbId: input.paymentDbId, reason: input.reason.slice(0, 200) },
    } as never)) as unknown as { id: string; status?: string | null };
    const st = r.status === 'processed' ? 'processed' : 'processing';
    return { razorpayRefundId: r.id, status: st, isTest: false };
  }
  if (!isTestSimulatorAllowed() && !input.isTestPayment) {
    throw new Error('PAYMENT_PROVIDER_NOT_CONFIGURED');
  }
  void admin;
  const rfnd = `rfnd_SIM_${crypto.randomBytes(8).toString('hex')}`;
  return { razorpayRefundId: rfnd, status: 'processed', isTest: true };
}
