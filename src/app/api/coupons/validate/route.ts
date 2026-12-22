import { z } from 'zod';
import { requireUser } from '@/lib/auth';
import { getRequestId, jsonError, jsonOk, parseJsonBody } from '@/lib/api';
import { createAdminSupabaseClient } from '@/lib/supabase/server';
import { getPlanByCode } from '@/lib/settings';
import { getMinimumPayablePaise } from '@/lib/billing/checkout';
import { formatPaiseInr } from '@/lib/billing/pricing';

export const dynamic = 'force-dynamic';

const schema = z.object({
  code: z.string().trim().min(1).max(40),
  planCode: z.string().trim().min(1).max(40),
});

export async function POST(request: Request) {
  const requestId = getRequestId(request);
  try {
    const user = await requireUser({ allowAnonymous: true });
    const body = await parseJsonBody(request, schema, 4000);
    const code = body.code.toUpperCase();
    const plan = await getPlanByCode(body.planCode);
    const admin = createAdminSupabaseClient();
    const minPaise = await getMinimumPayablePaise();

    const { data: coupon } = await admin.from('coupons').select('*').eq('code', code).maybeSingle();
    if (!coupon || !plan) {
      return jsonOk({ valid: false, code, message: 'That coupon code does not exist or plan is unavailable.' });
    }
    const now = Date.now();
    if (!coupon.active || (coupon.starts_at && Date.parse(coupon.starts_at) > now) || (coupon.expires_at && Date.parse(coupon.expires_at) <= now)) {
      return jsonOk({ valid: false, code, message: 'This coupon has expired or is not active yet.' });
    }
    if (plan.code === 'free' || plan.price_paise < coupon.min_amount_paise || plan.price_paise < minPaise) {
      return jsonOk({ valid: false, code, message: `This coupon applies only to paid plans of at least ${formatPaiseInr(Math.max(coupon.min_amount_paise, minPaise))}.` });
    }
    if (Array.isArray(coupon.applies_to_codes) && coupon.applies_to_codes.length > 0 && !coupon.applies_to_codes.includes(plan.code)) {
      return jsonOk({ valid: false, code, message: `This coupon is valid only on: ${(coupon.applies_to_codes as string[]).join(', ')}.` });
    }

    // Purge expired 30-min reservations in same way SQL function does for an accurate preview count.
    await admin.from('coupon_redemptions').update({ status: 'released', updated_at: new Date().toISOString() })
      .eq('coupon_id', coupon.id).eq('status', 'reserved').lt('reserved_at', new Date(now - 30 * 60_000).toISOString());

    const [{ count: totalCount }, { count: userCount }] = await Promise.all([
      admin.from('coupon_redemptions').select('id', { count: 'exact', head: true }).eq('coupon_id', coupon.id).in('status', ['reserved', 'redeemed']),
      admin.from('coupon_redemptions').select('id', { count: 'exact', head: true }).eq('coupon_id', coupon.id).eq('user_id', user.id).in('status', ['reserved', 'redeemed']),
    ]);
    if ((coupon.max_redemptions !== null && (totalCount ?? 0) >= coupon.max_redemptions) || (userCount ?? 0) >= coupon.per_user_limit) {
      return jsonOk({ valid: false, code, message: 'This coupon has reached its usage limit (or your personal redemption limit).' });
    }

    const subtotalPaise = plan.price_paise;
    let discountPaise = coupon.type === 'percent'
      ? Math.round((subtotalPaise * coupon.value) / 100)
      : Math.min(subtotalPaise, coupon.value);
    if (coupon.type === 'percent' && coupon.max_discount_paise !== null) discountPaise = Math.min(discountPaise, coupon.max_discount_paise);
    discountPaise = Math.max(0, Math.min(discountPaise, subtotalPaise - minPaise));
    const amountPaise = subtotalPaise - discountPaise;

    return jsonOk({
      valid: true,
      code: coupon.code,
      subtotalPaise,
      discountPaise,
      amountPaise,
      message: `Coupon ${code} applied: you pay ${formatPaiseInr(amountPaise)} (saved ${formatPaiseInr(discountPaise)}). Final price confirmed when you start checkout.`,
    });
  } catch (err) {
    return jsonError(err, requestId);
  }
}
