import { describe, expect, it } from 'vitest';
import {
  computeGstBreakdown as _unused, // compile guard only - not used
} from '@/lib/billing/pricing';
void _unused;
import {
  decideCheckoutMode,
  decideRefundEligibility,
  evaluatePurchaseGate,
  verifyOrderPaymentSignature,
  verifySubscriptionPaymentSignature,
  verifyWebhookSignature,
  signOrderPaymentPayload,
  computeHmacHex,
} from '@/lib/billing/payment-policy';

describe('payment policy & HMAC verification', () => {
  it('blocks Free plan purchase and requires verified non-anonymous email', () => {
    expect(evaluatePurchaseGate({ planKind: 'free', planPricePaise: 0, planCode: 'free', hasEmail: true, emailVerified: true }).code).toBe('FREE_PLAN_NOT_PURCHASABLE');
    expect(evaluatePurchaseGate({ planKind: 'one_time', planPricePaise: 14900, planCode: 'premium_download', hasEmail: false, emailVerified: false }).code).toBe('EMAIL_VERIFICATION_REQUIRED');
    expect(evaluatePurchaseGate({ planKind: 'one_time', planPricePaise: 14900, planCode: 'premium_download', hasEmail: true, emailVerified: true }).allowed).toBe(true);
    expect(evaluatePurchaseGate({ planKind: 'one_time', planPricePaise: 14900, planCode: 'premium_download', hasEmail: true, emailVerified: true, paymentsFlagEnabled: false }).code).toBe('PAYMENTS_DISABLED');
  });

  it('selects AutoPay only when flag + Razorpay plan exist, else fixed-term non-renewing pass', () => {
    const auto = decideCheckoutMode({ planKind: 'subscription', planAllowFixedTermPass: true, billingInterval: 'month', autoPayFlagEnabled: true, razorpayPlanId: 'plan_123' });
    expect(auto.mode).toBe('subscription');
    expect(auto.renewalLabel).toContain('Auto-renews');

    const pass = decideCheckoutMode({ planKind: 'subscription', planAllowFixedTermPass: true, billingInterval: 'year', durationDays: 365, autoPayFlagEnabled: false, razorpayPlanId: null });
    expect(pass.mode).toBe('fixed_term');
    expect(pass.accessDays).toBe(365);
    expect(pass.renewalLabel).toContain('never auto-debits');

    const oneTime = decideCheckoutMode({ planKind: 'one_time', planAllowFixedTermPass: true, autoPayFlagEnabled: true });
    expect(oneTime.checkoutKind).toBe('one_time');
    expect(oneTime.accessDays).toBeNull();
  });

  it('verifies real HMAC signatures and rejects tampering', () => {
    const secret = 'rzp_test_secret';
    const sig = signOrderPaymentPayload('order_abc', 'pay_xyz', secret);
    expect(verifyOrderPaymentSignature({ razorpayOrderId: 'order_abc', razorpayPaymentId: 'pay_xyz', signature: sig }, secret)).toBe(true);
    expect(verifyOrderPaymentSignature({ razorpayOrderId: 'order_evil', razorpayPaymentId: 'pay_xyz', signature: sig }, secret)).toBe(false);
    expect(verifyOrderPaymentSignature({ razorpayOrderId: 'order_abc', razorpayPaymentId: 'pay_xyz', signature: 'zzzz' }, secret)).toBe(false);

    const subSig = computeHmacHex('pay_1|sub_1', secret);
    expect(verifySubscriptionPaymentSignature({ razorpaySubscriptionId: 'sub_1', razorpayPaymentId: 'pay_1', signature: subSig }, secret)).toBe(true);
    expect(verifySubscriptionPaymentSignature({ razorpaySubscriptionId: 'sub_2', razorpayPaymentId: 'pay_1', signature: subSig }, secret)).toBe(false);

    const raw = '{"event":"payment.captured"}';
    const whSig = computeHmacHex(raw, 'whsec');
    expect(verifyWebhookSignature(raw, whSig, 'whsec')).toBe(true);
    expect(verifyWebhookSignature(raw + ' ', whSig, 'whsec')).toBe(false);
    expect(verifyWebhookSignature(raw, whSig, '')).toBe(false);
  });

  it('enforces 7-day nothing-downloaded refunds, duplicate auto-refund and tech review', () => {
    const now = new Date('2026-12-21T00:00:00Z');
    expect(decideRefundEligibility({ paymentStatus: 'captured', amountPaise: 14900, capturedAt: '2026-12-20T00:00:00Z', orderDownloadedAt: null, reasonType: 'nothing_downloaded', now }).outcome).toBe('auto_approve');
    expect(decideRefundEligibility({ paymentStatus: 'captured', amountPaise: 14900, capturedAt: '2026-12-20T00:00:00Z', orderDownloadedAt: '2026-12-20T02:00:00Z', reasonType: 'nothing_downloaded', now }).outcome).toBe('not_refundable');
    expect(decideRefundEligibility({ paymentStatus: 'captured', amountPaise: 14900, capturedAt: '2026-12-01T00:00:00Z', orderDownloadedAt: null, reasonType: 'nothing_downloaded', now }).reasonCode).toBe('OUTSIDE_7_DAY_WINDOW');
    expect(decideRefundEligibility({ paymentStatus: 'captured', amountPaise: 14900, capturedAt: '2026-12-20T00:00:00Z', orderDownloadedAt: null, reasonType: 'duplicate', isDuplicateCharge: true, now }).outcome).toBe('auto_approve');
    expect(decideRefundEligibility({ paymentStatus: 'captured', amountPaise: 14900, capturedAt: '2026-01-01T00:00:00Z', orderDownloadedAt: '2026-01-02T00:00:00Z', reasonType: 'technical_failure', now }).outcome).toBe('manual_review');
    expect(decideRefundEligibility({ paymentStatus: 'refunded', amountPaise: 14900, capturedAt: '2026-12-20T00:00:00Z', reasonType: 'nothing_downloaded', now }).reasonCode).toBe('PAYMENT_NOT_CAPTURED');
    expect(decideRefundEligibility({ paymentStatus: 'captured', amountPaise: 14900, alreadyRefundedPaise: 14900, capturedAt: '2026-12-20T00:00:00Z', reasonType: 'duplicate', isDuplicateCharge: true, now }).reasonCode).toBe('ALREADY_REFUNDED');
  });
});
