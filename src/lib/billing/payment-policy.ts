// Pure payment gate, signature math and refund policy rules.
// NOTE: Uses node:crypto — import from server code and tests only (never from browser bundles).

import { createHmac, timingSafeEqual } from 'node:crypto';

export const REFUND_WINDOW_DAYS = 7;
export const TECH_FAILURE_ASSUMPTION_NOTE =
  'Policy assumption (documented transparently, not a legal guarantee): for a genuine technical failure preventing export after download, an administrator may approve a one-click refund with a written reason. Standard self-serve 7-day refunds apply only when nothing has been downloaded.';

export function verifyHmacHex(expectedHex: string, givenHex: string): boolean {
  const cleanA = expectedHex.trim().toLowerCase();
  const cleanB = (givenHex ?? '').trim().toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(cleanA) || !/^[0-9a-f]{64}$/.test(cleanB)) return false;
  const a = Buffer.from(cleanA, 'hex');
  const b = Buffer.from(cleanB, 'hex');
  return a.length === b.length && timingSafeEqual(a, b);
}

export function computeHmacHex(message: string, secret: string): string {
  return createHmac('sha256', secret).update(message, 'utf8').digest('hex');
}

export function signOrderPaymentPayload(razorpayOrderId: string, razorpayPaymentId: string, keySecret: string): string {
  return computeHmacHex(`${razorpayOrderId}|${razorpayPaymentId}`, keySecret);
}

export function verifyOrderPaymentSignature(
  input: { razorpayOrderId: string; razorpayPaymentId: string; signature: string },
  keySecret: string,
): boolean {
  if (!keySecret || !input.razorpayOrderId || !input.razorpayPaymentId) return false;
  const expected = signOrderPaymentPayload(input.razorpayOrderId, input.razorpayPaymentId, keySecret);
  return verifyHmacHex(expected, input.signature);
}

export function verifySubscriptionPaymentSignature(
  input: { razorpaySubscriptionId: string; razorpayPaymentId: string; signature: string },
  keySecret: string,
): boolean {
  if (!keySecret || !input.razorpaySubscriptionId || !input.razorpayPaymentId) return false;
  const expected = computeHmacHex(`${input.razorpayPaymentId}|${input.razorpaySubscriptionId}`, keySecret);
  return verifyHmacHex(expected, input.signature);
}

export function verifyWebhookSignature(rawBody: string, signature: string, webhookSecret: string): boolean {
  if (!webhookSecret || !rawBody) return false;
  const expected = computeHmacHex(rawBody, webhookSecret);
  return verifyHmacHex(expected, signature);
}

export interface PurchaseGateInput {
  planKind: 'free' | 'one_time' | 'subscription';
  planPricePaise: number;
  planCode: string;
  hasEmail: boolean;
  emailVerified: boolean;
  isAnonymous?: boolean;
  paymentsFlagEnabled?: boolean;
  minimumPayablePaise?: number;
}

export interface PurchaseGateResult {
  allowed: boolean;
  status: number;
  code: string;
  message: string;
}

export function evaluatePurchaseGate(input: PurchaseGateInput): PurchaseGateResult {
  if (input.paymentsFlagEnabled === false) {
    return { allowed: false, status: 503, code: 'PAYMENTS_DISABLED', message: 'Payments are temporarily paused by the operator. Nothing has been charged.' };
  }
  if (input.planKind === 'free' || input.planCode === 'free' || input.planPricePaise <= 0) {
    return { allowed: false, status: 422, code: 'FREE_PLAN_NOT_PURCHASABLE', message: 'The Free plan does not need payment.' };
  }
  if (input.isAnonymous || !input.hasEmail || !input.emailVerified) {
    return {
      allowed: false,
      status: 403,
      code: 'EMAIL_VERIFICATION_REQUIRED',
      message: 'You can edit for free, but buying requires a verified email address so we can send your invoice and protect your purchase.',
    };
  }
  if (!Number.isInteger(input.planPricePaise) || input.planPricePaise < (input.minimumPayablePaise ?? 100)) {
    return { allowed: false, status: 422, code: 'INVALID_PLAN_PRICE', message: 'This plan price is below the minimum payable threshold.' };
  }
  return { allowed: true, status: 200, code: 'OK', message: 'Purchase allowed.' };
}

export interface CheckoutModeDecision {
  mode: 'one_time' | 'subscription' | 'fixed_term';
  checkoutKind: 'one_time' | 'fixed_term';
  accessDays: number | null;
  title: string;
  renewalLabel: string;
  termsLine: string;
  usesRazorpayPlan: boolean;
}

export function decideCheckoutMode(input: {
  planKind: 'free' | 'one_time' | 'subscription';
  planAllowFixedTermPass: boolean;
  billingInterval?: string | null;
  durationDays?: number | null;
  autoPayFlagEnabled: boolean;
  razorpayPlanId?: string | null;
}): CheckoutModeDecision {
  if (input.planKind === 'one_time') {
    return {
      mode: 'one_time',
      checkoutKind: 'one_time',
      accessDays: null,
      title: 'One-time purchase',
      renewalLabel: 'One-time payment · never renews · no mandate saved',
      termsLine: 'Pay once. Nothing auto-renews. Lifetime download rights are for this resume; 30-day extras are shown in plan features.',
      usesRazorpayPlan: false,
    };
  }
  if (input.planKind === 'free') {
    return {
      mode: 'one_time',
      checkoutKind: 'one_time',
      accessDays: null,
      title: 'Free plan',
      renewalLabel: 'Free · no payment required',
      termsLine: 'Free account requires no payment and never auto-renews.',
      usesRazorpayPlan: false,
    };
  }
  if (input.autoPayFlagEnabled && input.razorpayPlanId && input.razorpayPlanId.trim() !== '') {
    const interval = input.billingInterval === 'year' ? 'year' : 'month';
    return {
      mode: 'subscription',
      checkoutKind: 'one_time',
      accessDays: input.durationDays ?? null,
      title: `Razorpay AutoPay subscription (${interval}ly)`,
      renewalLabel: `Auto-renews every ${interval} via Razorpay subscription until cancelled`,
      termsLine: `Renewal is automatic every ${interval}. Cancel anytime from Billing in ≤2 clicks and keep access until the current period ends.`,
      usesRazorpayPlan: true,
    };
  }
  const days = input.durationDays ?? (input.billingInterval === 'year' ? 365 : 30);
  return {
    mode: 'fixed_term',
    checkoutKind: 'fixed_term',
    accessDays: days,
    title: `Fixed-term ${days}-day pass (non-renewing)`,
    renewalLabel: `Non-renewing ${days}-day pass · never auto-debits`,
    termsLine: `Access for ${days} days, no auto-renewal and no recurring mandate. Renew manually only if you choose to.`,
    usesRazorpayPlan: false,
  };
}

export type RefundReasonType = 'nothing_downloaded' | 'duplicate' | 'technical_failure' | 'other';

export interface RefundDecision {
  outcome: 'auto_approve' | 'manual_review' | 'not_refundable';
  refundablePaise: number;
  reasonCode: string;
  explanation: string;
}

export function decideRefundEligibility(input: {
  paymentStatus: string;
  amountPaise: number;
  alreadyRefundedPaise?: number;
  capturedAt: string | Date | null;
  orderDownloadedAt?: string | Date | null;
  reasonType: RefundReasonType;
  /** True only when the server verified this payment is an extra captured charge on an already-paid order. */
  isDuplicateCharge?: boolean;
  now?: Date;
}): RefundDecision {
  const now = input.now ?? new Date();
  const already = Math.max(0, input.alreadyRefundedPaise ?? 0);
  const remaining = Math.max(0, Math.round(input.amountPaise - already));

  if (input.paymentStatus !== 'captured' && input.paymentStatus !== 'partially_refunded') {
    return {
      outcome: 'not_refundable',
      refundablePaise: 0,
      reasonCode: 'PAYMENT_NOT_CAPTURED',
      explanation: input.paymentStatus === 'refunded'
        ? 'This payment has already been refunded in full.'
        : 'Only captured payments can be refunded. Failed or pending charges are not debited.',
    };
  }
  if (remaining <= 0) {
    return { outcome: 'not_refundable', refundablePaise: 0, reasonCode: 'ALREADY_REFUNDED', explanation: 'The full amount has already been refunded.' };
  }
  if (input.reasonType === 'duplicate') {
    if (input.isDuplicateCharge !== true) {
      return {
        outcome: 'not_refundable',
        refundablePaise: 0,
        reasonCode: 'NOT_A_DUPLICATE_CHARGE',
        explanation: 'Duplicate auto-refunds apply only to an extra captured charge on an order that was already paid. For your original purchase, choose 7-day undownloaded or Technical problem.',
      };
    }
    return {
      outcome: 'auto_approve',
      refundablePaise: remaining,
      reasonCode: 'DUPLICATE_AUTO',
      explanation: 'This extra duplicate charge is refunded automatically in full, regardless of downloads, while your original order unlock stays active.',
    };
  }
  if (input.reasonType === 'technical_failure') {
    return {
      outcome: 'manual_review',
      refundablePaise: remaining,
      reasonCode: 'TECH_FAILURE_REVIEW',
      explanation: 'Tell us what failed. An administrator reviews technical-failure requests and can approve a one-click refund with a reason.',
    };
  }
  if (input.reasonType === 'nothing_downloaded' || input.reasonType === 'other') {
    const capturedMs = input.capturedAt instanceof Date ? input.capturedAt.getTime() : input.capturedAt ? Date.parse(input.capturedAt) : NaN;
    const ageMs = Number.isFinite(capturedMs) ? now.getTime() - capturedMs : Number.POSITIVE_INFINITY;
    const withinWindow = ageMs >= -60_000 && ageMs <= REFUND_WINDOW_DAYS * 24 * 60 * 60 * 1000;
    const nothingDownloaded = !input.orderDownloadedAt;

    if (withinWindow && nothingDownloaded) {
      return {
        outcome: 'auto_approve',
        refundablePaise: remaining,
        reasonCode: 'SEVEN_DAY_UNDOWNLOADED',
        explanation: `Full refund within ${REFUND_WINDOW_DAYS} days when nothing has been downloaded from this purchase.`,
      };
    }
    if (!nothingDownloaded) {
      return {
        outcome: 'not_refundable',
        refundablePaise: 0,
        reasonCode: 'DOWNLOADED_OUTSIDE_AUTO_RULE',
        explanation: 'This refund cannot be self-approved because a file from this purchase was downloaded. If something broke technically, choose “Technical problem” above so an admin can review it.',
      };
    }
    return {
      outcome: 'not_refundable',
      refundablePaise: 0,
      reasonCode: 'OUTSIDE_7_DAY_WINDOW',
      explanation: `The automatic ${REFUND_WINDOW_DAYS}-day refund window for undownloaded purchases has ended. You can still raise a support ticket for a billing question.`,
    };
  }
  return { outcome: 'not_refundable', refundablePaise: 0, reasonCode: 'NOT_ELIGIBLE', explanation: 'This payment is not eligible for an automatic refund.' };
}

export function checkMinimumPayableAfterCoupon(amountPaise: number, minimumPayablePaise: number): boolean {
  return Number.isInteger(amountPaise) && amountPaise >= minimumPayablePaise && minimumPayablePaise >= 100;
}
