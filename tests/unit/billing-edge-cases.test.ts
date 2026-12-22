import { describe, expect, it } from 'vitest';
import {
  DEFAULT_MINIMUM_PAYABLE_PAISE,
  annualSavingsPercent,
  clampNonNegativeInt,
  computeCouponDiscount,
  computeGstBreakdown,
  effectiveMonthlyPricePaise,
  formatPaiseInr,
  planRenewalSummary,
  validateCouponEligibility,
  type CouponLike,
} from '@/lib/billing/pricing';
import {
  FEATURE_KEYS,
  computeEffectiveSubscriptionState,
  decideResumeExport,
  hasFeatureInRows,
  isEntitlementActive,
  type ActiveSubscriptionLike,
  type EntitlementRowLike,
} from '@/lib/billing/entitlements';
import {
  TECH_FAILURE_ASSUMPTION_NOTE,
  checkMinimumPayableAfterCoupon,
  decideCheckoutMode,
  decideRefundEligibility,
  evaluatePurchaseGate,
  verifyHmacHex,
  verifyOrderPaymentSignature,
  verifySubscriptionPaymentSignature,
  verifyWebhookSignature,
} from '@/lib/billing/payment-policy';

describe('pricing.ts remaining branches', () => {
  it('clamps non-finite, negative and fractional integers', () => {
    expect(clampNonNegativeInt(Number.NaN)).toBe(0);
    expect(clampNonNegativeInt(Number.POSITIVE_INFINITY)).toBe(0);
    expect(clampNonNegativeInt(-42.6)).toBe(0);
    expect(clampNonNegativeInt(15.6)).toBe(16);
    expect(DEFAULT_MINIMUM_PAYABLE_PAISE).toBe(4900);
  });

  it('computes flat vs percent discounts with min/max edges and default minimumPayablePaise', () => {
    // default minPayable 4900 when omitted, maxDiscount undefined, value 95% -> capped to 10000 discount on 14900 subtotal (14900-4900=10000)
    const d1 = computeCouponDiscount({ coupon: { code: 'C95', type: 'percent', value: 95 }, subtotalPaise: 14900 });
    expect(d1).toEqual({ subtotalPaise: 14900, discountPaise: 10000, amountPaise: 4900 });

    // minimumPayablePaise > subtotal -> minPayable = subtotal -> discount 0
    const d2 = computeCouponDiscount({ coupon: { code: 'FLAT', type: 'flat', value: 5000 }, subtotalPaise: 3000, minimumPayablePaise: 10000 });
    expect(d2).toEqual({ subtotalPaise: 3000, discountPaise: 0, amountPaise: 3000 });

    // negative flat value -> discount clamps >= 0
    const d3 = computeCouponDiscount({ coupon: { code: 'NEG', type: 'flat', value: -100 }, subtotalPaise: 14900 });
    expect(d3.discountPaise).toBe(0);

    // flat value larger than subtotal clamps to subtotal
    expect(computeCouponDiscount({ coupon: { code: 'BIG', type: 'flat', value: 99999 }, subtotalPaise: 9900, minimumPayablePaise: 4900 }).discountPaise).toBe(5000);
  });

  it('validates coupon eligibility with defaults, null dates/arrays and exact boundaries', () => {
    const base: CouponLike = { code: 'B', type: 'percent', value: 10 };
    expect(validateCouponEligibility(base, { subtotalPaise: 10000, planCode: 'pro_monthly' }).ok).toBe(true); // no now / min / dates
    expect(validateCouponEligibility(base, { subtotalPaise: 0, planCode: 'pro_monthly' }).code).toBe('COUPON_MINIMUM_NOT_MET'); // subtotal <= 0
    expect(validateCouponEligibility({ ...base, min_amount_paise: 10000 }, { subtotalPaise: 10000, planCode: 'pro_monthly' }).ok).toBe(true); // equal min ok
    expect(validateCouponEligibility({ ...base, min_amount_paise: 12000 }, { subtotalPaise: 10000, planCode: 'pro_monthly' }).code).toBe('COUPON_MINIMUM_NOT_MET');

    // default minPayable 4900 on subtotal 4000 (below floor) with min_amount undefined -> second subtotal<minPayable branch
    expect(validateCouponEligibility(base, { subtotalPaise: 4000, planCode: 'pro_monthly' }).code).toBe('COUPON_MINIMUM_NOT_MET');

    const farPast = new Date('2099-01-01T00:00:00Z');
    expect(validateCouponEligibility(base, { subtotalPaise: 10000, planCode: 'pro_monthly', now: farPast }).ok).toBe(true); // dates undefined

    const cDates: CouponLike = { ...base, starts_at: null, expires_at: null, active: true, applies_to_codes: null };
    expect(validateCouponEligibility(cDates, { subtotalPaise: 10000, planCode: 'pro_monthly' }).ok).toBe(true);
    const cEmptyArr: CouponLike = { ...base, applies_to_codes: [] };
    expect(validateCouponEligibility(cEmptyArr, { subtotalPaise: 10000, planCode: 'pro_monthly' }).ok).toBe(true);
    const cMatchArr: CouponLike = { ...base, applies_to_codes: ['pro_monthly'], starts_at: '2020-01-01T00:00:00Z' };
    expect(validateCouponEligibility(cMatchArr, { subtotalPaise: 10000, planCode: 'pro_monthly', minimumPayablePaise: 100 }).ok).toBe(true);

    // Real current time branch (opts.now omitted) using far future expiry and far past start
    expect(validateCouponEligibility({ ...base, starts_at: '2020-01-01T00:00:00Z', expires_at: '2099-01-01T00:00:00Z' }, { subtotalPaise: 10000, planCode: 'pro_monthly' }).ok).toBe(true);
    // Expired at exact timestamp (<= now)
    const atExpiry = new Date('2026-12-21T00:00:00.000Z');
    expect(validateCouponEligibility({ ...base, expires_at: '2026-12-21T00:00:00.000Z' }, { subtotalPaise: 10000, planCode: 'pro_monthly', now: atExpiry }).code).toBe('COUPON_EXPIRED_OR_INACTIVE');
  });

  it('computes GST breakdown defaults, zero rates, zero total and subtotal override', () => {
    const defRate = computeGstBreakdown({ totalPaise: 11800, gstRegistered: true, discountPaise: 2000, subtotalPaise: 13800 }); // gstRatePercent omitted -> 18
    expect(defRate).toEqual({ subtotalPaise: 13800, discountPaise: 2000, taxablePaise: 10000, gstPaise: 1800, totalPaise: 11800, gstApplied: true });
    // discount > total caps to total; default discount 0 when omitted on total 0
    const zero = computeGstBreakdown({ totalPaise: 0, gstRegistered: true });
    expect(zero.discountPaise).toBe(0);
    expect(zero.gstApplied).toBe(false);
    expect(zero.gstPaise).toBe(0);
    const rateZero = computeGstBreakdown({ totalPaise: 5000, gstRegistered: true, gstRatePercent: 0, discountPaise: 99999 });
    expect(rateZero.gstApplied).toBe(false);
    expect(rateZero.discountPaise).toBe(5000); // capped at totalPaise
  });

  it('computes annual savings 0 when monthly cost is 0 and renewal summaries with all defaults/branches', () => {
    expect(annualSavingsPercent(1000, 0)).toBe(0);
    expect(annualSavingsPercent(-100, 20000)).toBe(0); // annual clamped to 0
    expect(effectiveMonthlyPricePaise(-500)).toBe(0);
    expect(formatPaiseInr(-100)).toBe(formatPaiseInr(0));

    expect(planRenewalSummary({ kind: 'subscription', billingInterval: 'year', isFixedTerm: true, durationDays: null }).short).toBe('365-day pass — does not auto-renew');
    expect(planRenewalSummary({ kind: 'subscription', billingInterval: 'month', isFixedTerm: true, durationDays: null }).short).toBe('30-day pass — does not auto-renew');
    expect(planRenewalSummary({ kind: 'subscription', billingInterval: 'month', isFixedTerm: true, durationDays: 45 }).short).toContain('45-day');
    expect(planRenewalSummary({ kind: 'subscription', billingInterval: 'year' }).detail).toContain('every year');
    expect(planRenewalSummary({ kind: 'subscription', billingInterval: null }).short).toContain('month');
    expect(planRenewalSummary({ kind: 'one_time' }).detail).toContain('30-day extras');
  });
});

describe('entitlements.ts remaining branches', () => {
  it('uses default now and handles invalid expiry / undefined resumeId branches', () => {
    const farStart = '2020-01-01T00:00:00Z';
    const row: EntitlementRowLike = { feature: FEATURE_KEYS.premiumPdf, resume_id: null, starts_at: farStart, expires_at: '2099-01-01T00:00:00Z' };
    expect(isEntitlementActive(row)).toBe(true); // default now
    expect(isEntitlementActive({ ...row, expires_at: 'not-a-real-date' })).toBe(false); // NaN exp branch
    expect(isEntitlementActive({ ...row, expires_at: '2020-06-01T00:00:00Z' })).toBe(false); // exp <= now without NaN (NaN branch false)

    const specific: EntitlementRowLike = { feature: 'docx_download', resume_id: 'r-1', starts_at: farStart, expires_at: null };
    expect(hasFeatureInRows([specific], 'docx_download')).toBe(false); // resumeId omitted (!null false) and r.resume_id non-null
    expect(hasFeatureInRows([row], 'docx_download')).toBe(false); // r.feature === feature false
    expect(hasFeatureInRows([{ ...specific, starts_at: '2099-01-01T00:00:00Z' }], 'docx_download', 'r-1')).toBe(false); // isEntitlementActive false short-circuits before resume check
    expect(hasFeatureInRows([specific], 'docx_download', 'r-1')).toBe(true);
  });

  it('hits PRO_PDF_REQUIRED when pro template styling is allowed but premiumPdf is false, and docx paidStyle branches', () => {
    // templateTier pro, premiumTemplates true -> passes line 81, isFreeBasicPdf false -> requires premiumPdf!
    const proPdfDenied = decideResumeExport({ format: 'pdf', templateTier: 'pro', entitlements: { premiumPdf: false, docxDownload: true, premiumTemplates: true } });
    expect(proPdfDenied.code).toBe('PRO_PDF_REQUIRED');
    expect(proPdfDenied.allowed).toBe(false);

    // docx format with docxDownload true and pro template without premiumTemplates? (hits PRO_TEMPLATE_REQUIRED before return)
    const docxLockedByTemplate = decideResumeExport({ format: 'docx', templateTier: 'pro', entitlements: { premiumPdf: false, docxDownload: true, premiumTemplates: false } });
    expect(docxLockedByTemplate.code).toBe('PRO_TEMPLATE_REQUIRED');

    const docxOk = decideResumeExport({ format: 'docx', templateTier: 'pro', templateActive: true, entitlements: { premiumPdf: false, docxDownload: true, premiumTemplates: true } });
    expect(docxOk).toEqual({ allowed: true, paidStyle: true }); // docx has isFreeBasicPdf false -> paidStyle true even with premiumPdf false
  });

  it('computes subscription summary with defaults, trialing, null/invalid period ends, multiple nextEnds and grace windows', () => {
    const now = new Date('2026-12-21T12:00:00Z');
    const subs: ActiveSubscriptionLike[] = [
      { status: 'trialing', current_period_end: null }, // active with null period end -> Number.isFinite(NaN) false inner branch
      { status: 'active', current_period_end: '2027-05-01T00:00:00Z' }, // nextEnd set (nextEnd === null true first)
      { status: 'active', current_period_end: '2027-03-01T00:00:00Z' }, // smaller than nextEnd -> endTs > nextEnd false
      { status: 'active', current_period_end: '2027-08-01T00:00:00Z' }, // bigger than nextEnd -> endTs > nextEnd true
      { status: 'active', current_period_end: 'bad-date' }, // not null, endValid false (NaN) -> skips active branch; graceStatuses false
      { status: 'past_due', current_period_end: null, grace_until: null }, // grace branch, grace_until null -> graceTs NaN -> false
      { status: 'pending', current_period_end: null, grace_until: '2099-01-01T00:00:00Z' }, // (not used for > now check unless future relative to 2026 -> 2099 is future!) smaller than later? put 2027 below
      { status: 'halted', current_period_end: null, grace_until: 'bad-grace-date' }, // Number.isFinite false on non-null grace_until
      { status: 'cancelled', current_period_end: '2028-01-01T00:00:00Z' }, // neither active nor grace
    ];
    const st = computeEffectiveSubscriptionState(subs, now);
    expect(st.hasActivePro).toBe(true);
    expect(st.nextEnd).toBe(new Date('2027-08-01T00:00:00Z').toISOString());
    expect(st.inGrace).toBe(true);
    expect(st.graceEndsAt).toBe('2099-01-01T00:00:00.000Z');

    // Multiple grace rows to hit graceEndsAt !== null branch of ternary and smaller grace comparison
    const grace2 = computeEffectiveSubscriptionState([
      { status: 'past_due', current_period_end: null, grace_until: '2026-12-25T00:00:00Z' },
      { status: 'past_due', current_period_end: 'bad', grace_until: '2026-12-23T00:00:00Z' },
      { status: 'expired', current_period_end: '2026-11-01T00:00:00Z' }, // endTs finite but status not active
    ], now);
    expect(grace2.hasActivePro).toBe(true);
    expect(grace2.nextEnd).toBeNull();
    expect(grace2.graceEndsAt).toBe('2026-12-25T00:00:00.000Z');

    // Default now parameter + empty subs
    expect(computeEffectiveSubscriptionState([])).toEqual({ hasActivePro: false, nextEnd: null, inGrace: false, graceEndsAt: null });
    expect(computeEffectiveSubscriptionState([{ status: 'active', current_period_end: '2099-01-01T00:00:00Z' }]).hasActivePro).toBe(true);
  });
});

describe('payment-policy.ts remaining branches', () => {
  it('verifies HMAC edge inputs: missing secrets, ids, uppercase hex with whitespace and non-hex signatures', () => {
    expect(TECH_FAILURE_ASSUMPTION_NOTE.length).toBeGreaterThan(20);
    expect(verifyHmacHex('zz', 'zz')).toBe(false);
    expect(verifyHmacHex('g'.repeat(64), 'a'.repeat(64))).toBe(false); // valid expected, non-hex given
    expect(verifyHmacHex('a'.repeat(64), 'g'.repeat(64))).toBe(false);

    const hex = 'a1b2c3d4'.repeat(8); // 64 hex chars
    expect(verifyHmacHex(`  ${hex.toUpperCase()}  `, ` ${hex} `)).toBe(true);

    expect(verifyOrderPaymentSignature({ razorpayOrderId: '', razorpayPaymentId: 'pay1', signature: 'x' }, 'sec')).toBe(false);
    expect(verifyOrderPaymentSignature({ razorpayOrderId: 'ord1', razorpayPaymentId: '', signature: 'x' }, 'sec')).toBe(false);
    expect(verifyOrderPaymentSignature({ razorpayOrderId: 'ord1', razorpayPaymentId: 'pay1', signature: hex }, '')).toBe(false);
    expect(verifyOrderPaymentSignature({ razorpayOrderId: 'ord1', razorpayPaymentId: 'pay1', signature: 'b'.repeat(64) }, 'sec')).toBe(false); // 64-char hex wrong HMAC -> timingSafeEqual false

    expect(verifySubscriptionPaymentSignature({ razorpaySubscriptionId: '', razorpayPaymentId: 'pay1', signature: hex }, 'sec')).toBe(false);
    expect(verifySubscriptionPaymentSignature({ razorpaySubscriptionId: 'sub1', razorpayPaymentId: '', signature: hex }, 'sec')).toBe(false);
    expect(verifySubscriptionPaymentSignature({ razorpaySubscriptionId: 'sub1', razorpayPaymentId: 'pay1', signature: hex }, '')).toBe(false);

    expect(verifyWebhookSignature('', hex, 'whsec')).toBe(false); // !rawBody true
    expect(verifyWebhookSignature('{}', 'c'.repeat(64), 'whsec')).toBe(false); // valid length hex but wrong digest
  });

  it('evaluates purchase gates for all combinations of free code/price, anonymous, unverified and integer boundaries', () => {
    expect(evaluatePurchaseGate({ planKind: 'one_time', planPricePaise: 14900, planCode: 'free', hasEmail: true, emailVerified: true }).code).toBe('FREE_PLAN_NOT_PURCHASABLE'); // planCode === 'free' second operand
    expect(evaluatePurchaseGate({ planKind: 'one_time', planPricePaise: 0, planCode: 'cheap', hasEmail: true, emailVerified: true }).code).toBe('FREE_PLAN_NOT_PURCHASABLE'); // price <= 0 third operand
    expect(evaluatePurchaseGate({ planKind: 'one_time', planPricePaise: 14900, planCode: 'p', hasEmail: true, emailVerified: true, isAnonymous: true }).code).toBe('EMAIL_VERIFICATION_REQUIRED'); // isAnonymous true short-circuit
    expect(evaluatePurchaseGate({ planKind: 'one_time', planPricePaise: 14900, planCode: 'p', hasEmail: true, emailVerified: false, isAnonymous: false }).code).toBe('EMAIL_VERIFICATION_REQUIRED');
    expect(evaluatePurchaseGate({ planKind: 'one_time', planPricePaise: 14900.5, planCode: 'p', hasEmail: true, emailVerified: true }).code).toBe('INVALID_PLAN_PRICE'); // !Number.isInteger
    expect(evaluatePurchaseGate({ planKind: 'one_time', planPricePaise: 50, planCode: 'p', hasEmail: true, emailVerified: true }).code).toBe('INVALID_PLAN_PRICE'); // 50 < default 100
    expect(evaluatePurchaseGate({ planKind: 'one_time', planPricePaise: 4900, planCode: 'p', hasEmail: true, emailVerified: true, minimumPayablePaise: 4900 }).allowed).toBe(true); // equal boundary OK
    expect(evaluatePurchaseGate({ planKind: 'one_time', planPricePaise: 4999, planCode: 'p', hasEmail: true, emailVerified: true, minimumPayablePaise: 5000 }).code).toBe('INVALID_PLAN_PRICE');
  });

  it('decides checkout modes for free kind, year interval subscription, trimmed-empty razorpayPlanId, durationDays null/default', () => {
    expect(decideCheckoutMode({ planKind: 'free', planAllowFixedTermPass: true, autoPayFlagEnabled: false }).title).toBe('Free plan');
    const subYear = decideCheckoutMode({ planKind: 'subscription', planAllowFixedTermPass: false, billingInterval: 'year', autoPayFlagEnabled: true, razorpayPlanId: 'plan_annual_1' });
    expect(subYear.mode).toBe('subscription');
    expect(subYear.title).toContain('(yearly)');
    expect(subYear.accessDays).toBeNull(); // durationDays undefined -> null
    expect(subYear.termsLine).toContain('every year');

    const subCustomDays = decideCheckoutMode({ planKind: 'subscription', planAllowFixedTermPass: false, billingInterval: null, durationDays: 90, autoPayFlagEnabled: true, razorpayPlanId: 'plan_90' });
    expect(subCustomDays.title).toContain('(monthly)'); // non-year interval -> month
    expect(subCustomDays.accessDays).toBe(90);

    const blankPlanId = decideCheckoutMode({ planKind: 'subscription', planAllowFixedTermPass: true, durationDays: undefined, billingInterval: null, autoPayFlagEnabled: true, razorpayPlanId: '   ' });
    expect(blankPlanId.mode).toBe('fixed_term');
    expect(blankPlanId.accessDays).toBe(30);

    const yearPassDefault = decideCheckoutMode({ planKind: 'subscription', planAllowFixedTermPass: true, billingInterval: 'year', durationDays: undefined, autoPayFlagEnabled: false, razorpayPlanId: null });
    expect(yearPassDefault.accessDays).toBe(365);
    const explicitPassDays = decideCheckoutMode({ planKind: 'subscription', planAllowFixedTermPass: true, billingInterval: 'year', durationDays: 180, autoPayFlagEnabled: false });
    expect(explicitPassDays.accessDays).toBe(180);
  });

  it('handles refund eligibility statuses, partial amounts, Date/null/invalid capturedAt, 60s clock skew and other reasonType', () => {
    const now = new Date('2026-12-21T00:00:00.000Z');
    const base = { paymentStatus: 'partially_refunded', amountPaise: 29900, capturedAt: '2026-12-20T00:00:00Z', orderDownloadedAt: null, reasonType: 'nothing_downloaded' as const, now };
    const partial = decideRefundEligibility({ ...base, alreadyRefundedPaise: 10000 });
    expect(partial.outcome).toBe('auto_approve');
    expect(partial.refundablePaise).toBe(19900); // Math.max(0, ...) remaining positive

    expect(decideRefundEligibility({ ...base, paymentStatus: 'failed', reasonType: 'duplicate' })).toMatchObject({ outcome: 'not_refundable', reasonCode: 'PAYMENT_NOT_CAPTURED' });
    expect(decideRefundEligibility({ ...base, paymentStatus: 'failed' }).explanation).toContain('Only captured payments');
    expect(decideRefundEligibility({ ...base, paymentStatus: 'refunded' }).explanation).toContain('already been refunded');

    // reasonType duplicate with isDuplicateCharge explicitly false (not true)
    expect(decideRefundEligibility({ ...base, reasonType: 'duplicate', isDuplicateCharge: false }).reasonCode).toBe('NOT_A_DUPLICATE_CHARGE');

    // capturedAt as Date instance + orderDownloadedAt as Date instance -> withinWindow true, nothingDownloaded false -> DOWNLOADED_OUTSIDE_AUTO_RULE
    const dl = decideRefundEligibility({
      ...base,
      capturedAt: new Date('2026-12-19T00:00:00.000Z'),
      orderDownloadedAt: new Date('2026-12-20T00:00:00.000Z'),
      reasonType: 'other',
    });
    expect(dl.reasonCode).toBe('DOWNLOADED_OUTSIDE_AUTO_RULE');

    // capturedAt null -> Number.isFinite(NaN) false -> ageMs Infinity -> OUTSIDE_7_DAY_WINDOW
    expect(decideRefundEligibility({ ...base, capturedAt: null }).reasonCode).toBe('OUTSIDE_7_DAY_WINDOW');
    expect(decideRefundEligibility({ ...base, capturedAt: 'totally-bogus-date' }).reasonCode).toBe('OUTSIDE_7_DAY_WINDOW');

    // Future capture beyond 60s skew -> ageMs >= -60_000 false
    const futureSkew = new Date(now.getTime() + 120_000).toISOString();
    expect(decideRefundEligibility({ ...base, capturedAt: futureSkew }).reasonCode).toBe('OUTSIDE_7_DAY_WINDOW');

    // Within 30s future skew (ageMs negative but >= -60000) -> auto_approve, orderDownloadedAt undefined -> nothingDownloaded true
    const futureOk = new Date(now.getTime() + 30_000).toISOString();
    expect(decideRefundEligibility({ ...base, capturedAt: futureOk, orderDownloadedAt: undefined, reasonType: 'other' }).reasonCode).toBe('SEVEN_DAY_UNDOWNLOADED');

    // Exact 7-day boundary (ageMs == window) -> allowed; +1ms beyond -> outside window
    const exact7d = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000).toISOString();
    expect(decideRefundEligibility({ ...base, capturedAt: exact7d }).outcome).toBe('auto_approve');
    const justOver7d = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000 - 1).toISOString();
    expect(decideRefundEligibility({ ...base, capturedAt: justOver7d }).reasonCode).toBe('OUTSIDE_7_DAY_WINDOW');

    // now omitted -> uses new Date() (fresh timestamp is inside window)
    expect(decideRefundEligibility({ paymentStatus: 'captured', amountPaise: 14900, capturedAt: new Date(), orderDownloadedAt: null, reasonType: 'nothing_downloaded' }).outcome).toBe('auto_approve');
  });

  it('checks minimum payable after coupon', () => {
    expect(checkMinimumPayableAfterCoupon(4900, 4900)).toBe(true);
    expect(checkMinimumPayableAfterCoupon(4800, 4900)).toBe(false); // amount < min
    expect(checkMinimumPayableAfterCoupon(5000.5, 4900)).toBe(false); // !Number.isInteger
    expect(checkMinimumPayableAfterCoupon(5000, 50)).toBe(false); // minimumPayablePaise < 100
  });
});
