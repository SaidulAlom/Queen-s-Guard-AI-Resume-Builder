import { describe, expect, it } from 'vitest';
import {
  annualSavingsPercent,
  computeCouponDiscount,
  computeGstBreakdown,
  effectiveMonthlyPricePaise,
  formatPaiseInr,
  planRenewalSummary,
  validateCouponEligibility,
} from '@/lib/billing/pricing';

describe('pricing math (DB prices in paise)', () => {
  it('keeps minimum payable floor on percent coupons and applies max cap', () => {
    expect(computeCouponDiscount({ coupon: { code: 'BIG', type: 'percent', value: 90 }, subtotalPaise: 14900, minimumPayablePaise: 4900 }))
      .toEqual({ subtotalPaise: 14900, discountPaise: 10000, amountPaise: 4900 });
    expect(computeCouponDiscount({ coupon: { code: 'CAP', type: 'percent', value: 50, max_discount_paise: 2000 }, subtotalPaise: 149900 }).discountPaise).toBe(2000);
  });

  it('handles flat coupons, zero subtotal and null coupons', () => {
    expect(computeCouponDiscount({ coupon: { code: 'F50', type: 'flat', value: 5000 }, subtotalPaise: 9900 }).amountPaise).toBe(4900);
    expect(computeCouponDiscount({ coupon: { code: 'F100', type: 'flat', value: 10000 }, subtotalPaise: 14900 }).discountPaise).toBe(10000);
    expect(computeCouponDiscount({ coupon: null, subtotalPaise: 29900 }).amountPaise).toBe(29900);
    expect(computeCouponDiscount({ coupon: { code: 'X', type: 'flat', value: 100 }, subtotalPaise: 0 }).amountPaise).toBe(0);
  });

  it('computes GST-inclusive split only when GST registered', () => {
    expect(computeGstBreakdown({ totalPaise: 11800, gstRegistered: false }).gstPaise).toBe(0);
    const g = computeGstBreakdown({ totalPaise: 11800, gstRegistered: true, gstRatePercent: 18 });
    expect(g.gstPaise).toBe(1800);
    expect(g.taxablePaise).toBe(10000);
    expect(g.gstApplied).toBe(true);
  });

  it('computes annual savings and effective monthly without hardcoding prices', () => {
    expect(effectiveMonthlyPricePaise(149900)).toBe(12492);
    expect(annualSavingsPercent(149900, 29900)).toBe(58);
    expect(annualSavingsPercent(0, 29900)).toBe(0);
    expect(annualSavingsPercent(500000, 1000)).toBe(0);
    expect(formatPaiseInr(14900)).toContain('149');
  });

  it('validates coupon windows, minimums and applicable plan codes', () => {
    const now = new Date('2026-12-21T10:00:00Z');
    const c = { code: 'OK', type: 'percent' as const, value: 10, min_amount_paise: 10000, starts_at: '2026-01-01T00:00:00Z', expires_at: '2027-01-01T00:00:00Z', active: true, applies_to_codes: ['premium_download'] };
    expect(validateCouponEligibility(c, { subtotalPaise: 14900, planCode: 'premium_download', now }).ok).toBe(true);
    expect(validateCouponEligibility(null, { subtotalPaise: 14900, planCode: 'premium_download', now }).code).toBe('COUPON_INVALID');
    expect(validateCouponEligibility(c, { subtotalPaise: 14900, planCode: 'free', now }).code).toBe('COUPON_MINIMUM_NOT_MET');
    expect(validateCouponEligibility(c, { subtotalPaise: 5000, planCode: 'premium_download', now }).code).toBe('COUPON_MINIMUM_NOT_MET');
    expect(validateCouponEligibility({ ...c, active: false }, { subtotalPaise: 14900, planCode: 'premium_download', now }).code).toBe('COUPON_EXPIRED_OR_INACTIVE');
    expect(validateCouponEligibility({ ...c, starts_at: '2027-05-01T00:00:00Z' }, { subtotalPaise: 14900, planCode: 'premium_download', now }).code).toBe('COUPON_EXPIRED_OR_INACTIVE');
    expect(validateCouponEligibility({ ...c, expires_at: '2026-12-01T00:00:00Z' }, { subtotalPaise: 14900, planCode: 'premium_download', now }).code).toBe('COUPON_EXPIRED_OR_INACTIVE');
    expect(validateCouponEligibility(c, { subtotalPaise: 14900, planCode: 'pro_monthly', now }).code).toBe('COUPON_NOT_APPLICABLE');
  });

  it('explains renewal state accurately for every plan type', () => {
    expect(planRenewalSummary({ kind: 'free' }).autoRenews).toBe(false);
    expect(planRenewalSummary({ kind: 'one_time' }).autoRenews).toBe(false);
    expect(planRenewalSummary({ kind: 'subscription', billingInterval: 'year', isFixedTerm: true }).short).toContain('365-day');
    expect(planRenewalSummary({ kind: 'subscription', billingInterval: 'year' }).autoRenews).toBe(true);
    expect(planRenewalSummary({ kind: 'subscription', billingInterval: 'month' }).short).toContain('month');
  });
});
