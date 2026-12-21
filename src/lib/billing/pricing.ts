/**
 * Pure money math in integer paise. Never uses floating-point currency or client-supplied prices.
 * All plan prices passed into these functions MUST originate from the database `plans.price_paise`.
 */

export interface CouponLike {
  code: string;
  type: 'percent' | 'flat';
  value: number;
  min_amount_paise?: number;
  max_discount_paise?: number | null;
  starts_at?: string | null;
  expires_at?: string | null;
  active?: boolean;
  applies_to_codes?: string[] | null;
}

export const DEFAULT_MINIMUM_PAYABLE_PAISE = 4900; // Policy default (₹49); server reads app_settings.billing.minimumPayablePaise from DB.

export interface DiscountResult {
  subtotalPaise: number;
  discountPaise: number;
  amountPaise: number;
}

export function clampNonNegativeInt(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.round(n));
}

export function computeCouponDiscount(input: {
  coupon: CouponLike | null;
  subtotalPaise: number;
  minimumPayablePaise?: number;
}): DiscountResult {
  const subtotalPaise = clampNonNegativeInt(input.subtotalPaise);
  const minPayable = Math.min(subtotalPaise, clampNonNegativeInt(input.minimumPayablePaise ?? DEFAULT_MINIMUM_PAYABLE_PAISE));
  if (!input.coupon || subtotalPaise === 0) return { subtotalPaise, discountPaise: 0, amountPaise: subtotalPaise };

  const c = input.coupon;
  let discount = 0;
  if (c.type === 'percent') {
    discount = Math.round((subtotalPaise * c.value) / 100);
    if (c.max_discount_paise !== null && c.max_discount_paise !== undefined) {
      discount = Math.min(discount, clampNonNegativeInt(c.max_discount_paise));
    }
  } else {
    discount = Math.min(subtotalPaise, clampNonNegativeInt(c.value));
  }
  const maxAllowedDiscount = Math.max(0, subtotalPaise - minPayable);
  discount = Math.max(0, Math.min(discount, maxAllowedDiscount));
  return { subtotalPaise, discountPaise: discount, amountPaise: subtotalPaise - discount };
}

export function validateCouponEligibility(
  coupon: CouponLike | null,
  opts: { subtotalPaise: number; planCode: string; now?: Date; minimumPayablePaise?: number },
): { ok: boolean; code?: string; message?: string } {
  if (!coupon) return { ok: false, code: 'COUPON_INVALID', message: 'Coupon code not found.' };
  if (opts.planCode === 'free' || opts.subtotalPaise <= 0) {
    return { ok: false, code: 'COUPON_MINIMUM_NOT_MET', message: 'Coupons apply only to paid plans.' };
  }
  const minPayable = opts.minimumPayablePaise ?? DEFAULT_MINIMUM_PAYABLE_PAISE;
  if (coupon.min_amount_paise !== undefined && opts.subtotalPaise < coupon.min_amount_paise) {
    return { ok: false, code: 'COUPON_MINIMUM_NOT_MET', message: 'This order does not meet the coupon minimum amount.' };
  }
  if (opts.subtotalPaise < minPayable) {
    return { ok: false, code: 'COUPON_MINIMUM_NOT_MET', message: 'This order is below the minimum payable amount.' };
  }
  const now = opts.now ?? new Date();
  if (coupon.active === false) return { ok: false, code: 'COUPON_EXPIRED_OR_INACTIVE', message: 'This coupon is currently inactive.' };
  if (coupon.starts_at && Date.parse(coupon.starts_at) > now.getTime()) {
    return { ok: false, code: 'COUPON_EXPIRED_OR_INACTIVE', message: 'This coupon is not active yet.' };
  }
  if (coupon.expires_at && Date.parse(coupon.expires_at) <= now.getTime()) {
    return { ok: false, code: 'COUPON_EXPIRED_OR_INACTIVE', message: 'This coupon has expired.' };
  }
  if (coupon.applies_to_codes && coupon.applies_to_codes.length > 0 && !coupon.applies_to_codes.includes(opts.planCode)) {
    return { ok: false, code: 'COUPON_NOT_APPLICABLE', message: 'This coupon does not apply to the selected plan.' };
  }
  return { ok: true };
}

export interface GstBreakdownInput {
  totalPaise: number;
  subtotalPaise?: number;
  discountPaise?: number;
  gstRegistered: boolean;
  gstRatePercent?: number;
}

export function computeGstBreakdown(input: GstBreakdownInput): {
  subtotalPaise: number;
  discountPaise: number;
  taxablePaise: number;
  gstPaise: number;
  totalPaise: number;
  gstApplied: boolean;
} {
  const totalPaise = clampNonNegativeInt(input.totalPaise);
  const discountPaise = Math.min(totalPaise, clampNonNegativeInt(input.discountPaise ?? 0));
  const subtotalPaise = input.subtotalPaise !== undefined ? clampNonNegativeInt(input.subtotalPaise) : totalPaise + discountPaise;
  const rate = input.gstRatePercent ?? 18;
  const gstApplied = Boolean(input.gstRegistered) && rate > 0 && totalPaise > 0;
  const gstPaise = gstApplied ? Math.round((totalPaise * rate) / (100 + rate)) : 0;
  return {
    subtotalPaise,
    discountPaise,
    taxablePaise: totalPaise - gstPaise,
    gstPaise,
    totalPaise,
    gstApplied,
  };
}

export function annualSavingsPercent(annualPricePaise: number, monthlyPricePaise: number): number {
  const annual = clampNonNegativeInt(annualPricePaise);
  const monthlyYearCost = clampNonNegativeInt(monthlyPricePaise) * 12;
  if (annual === 0 || monthlyYearCost === 0 || monthlyYearCost <= annual) return 0;
  return Math.round(((monthlyYearCost - annual) / monthlyYearCost) * 100);
}

export function effectiveMonthlyPricePaise(annualPricePaise: number): number {
  return Math.round(clampNonNegativeInt(annualPricePaise) / 12);
}

export function planRenewalSummary(input: {
  kind: 'free' | 'one_time' | 'subscription';
  billingInterval?: string | null;
  durationDays?: number | null;
  isFixedTerm?: boolean;
}): { short: string; detail: string; autoRenews: boolean } {
  if (input.kind === 'free') {
    return { short: 'Free forever — no card needed', detail: 'No payment method required and no auto-debit.', autoRenews: false };
  }
  if (input.kind === 'one_time') {
    return {
      short: 'Pay once — never auto-renews',
      detail: 'Lifetime download rights apply to the resume scope shown; 30-day extras last 30 days.',
      autoRenews: false,
    };
  }
  if (input.isFixedTerm) {
    const days = input.durationDays ?? (input.billingInterval === 'year' ? 365 : 30);
    return {
      short: `${days}-day pass — does not auto-renew`,
      detail: `Fixed-term access for ${days} days. No recurring mandate, no automatic charge. Keep existing files forever.`,
      autoRenews: false,
    };
  }
  const unit = input.billingInterval === 'year' ? 'year' : 'month';
  return {
    short: `Auto-renews every ${unit} until cancelled`,
    detail: `Charged by Razorpay every ${unit} while active. Cancel anytime in ≤2 clicks to keep access until the current period ends.`,
    autoRenews: true,
  };
}

export function formatPaiseInr(paise: number): string {
  return new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(clampNonNegativeInt(paise) / 100);
}
