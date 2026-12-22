import { z } from 'zod';
import { requireUser } from '@/lib/auth';
import { ApiError, getRequestId, jsonError, jsonOk, parseJsonBody } from '@/lib/api';
import { createAdminSupabaseClient } from '@/lib/supabase/server';
import { isFeatureEnabled } from '@/lib/settings';

export const dynamic = 'force-dynamic';

const schema = z.object({ code: z.string().trim().min(3).max(24) });

export function friendCouponCodeForReferral(referralId: string): string {
  return `FR10${referralId.replace(/-/g, '').slice(0, 12).toUpperCase()}`;
}

export async function POST(request: Request) {
  const requestId = getRequestId(request);
  try {
    const user = await requireUser({ allowAnonymous: false });
    if (!(await isFeatureEnabled('referrals_enabled', false))) {
      throw new ApiError('REFERRALS_DISABLED', 'The referrals programme is currently turned off by the operator (feature flag `referrals_enabled` is off).', 409);
    }
    const body = await parseJsonBody(request, schema, 2000);
    const code = body.code.toUpperCase();
    const admin = createAdminSupabaseClient();

    const { data: me } = await admin.from('profiles').select('user_id, referred_by, referral_code').eq('user_id', user.id).maybeSingle();
    if (!me) throw new ApiError('PROFILE_NOT_FOUND', 'Profile not found.', 404);
    if (me.referral_code === code) throw new ApiError('SELF_REFERRAL', 'You cannot use your own referral code.', 422);
    const { data: paidBefore } = await admin
      .from('payments')
      .select('id')
      .eq('user_id', user.id)
      .in('status', ['captured', 'partially_refunded'])
      .limit(1);
    if (paidBefore && paidBefore.length > 0) {
      throw new ApiError('REFERRAL_AFTER_PURCHASE', 'Referral codes can only be applied before your first paid order on this account.', 409);
    }

    const { data: existingRef } = await admin.from('referrals').select('id, status').eq('referred_id', user.id).maybeSingle();
    if (existingRef || me.referred_by) {
      return jsonOk({ ok: true, alreadyLinked: true, message: 'A referral code is already linked to your account.' });
    }

    const { data: referrer } = await admin.from('profiles').select('user_id').eq('referral_code', code).maybeSingle();
    if (!referrer || referrer.user_id === user.id) throw new ApiError('INVALID_REFERRAL_CODE', 'That referral code was not found (or is your own code).', 422);

    const { data: refRow, error: rErr } = await admin.from('referrals').insert({
      referrer_id: referrer.user_id,
      referred_id: user.id,
      status: 'pending',
      reward_credits: 30,
    }).select('id, status').single();
    if (rErr) {
      if (String(rErr.message).includes('duplicate')) return jsonOk({ ok: true, alreadyLinked: true, message: 'A referral code is already linked to your account.' });
      throw rErr;
    }
    await admin.from('profiles').update({ referred_by: referrer.user_id, updated_at: new Date().toISOString() }).eq('user_id', user.id).is('referred_by', null);

    const couponCode = friendCouponCodeForReferral(refRow!.id as string);
    const expires = new Date(Date.now() + 30 * 86400_000).toISOString();
    const { error: cErr } = await admin.from('coupons').insert({
      code: couponCode,
      type: 'percent',
      value: 10,
      min_amount_paise: 4900,
      per_user_limit: 1,
      max_redemptions: 1,
      expires_at: expires,
      active: true,
    });
    if (cErr && !String(cErr.message).includes('duplicate')) throw cErr;

    return jsonOk({
      ok: true,
      linked: true,
      friendCouponCode: couponCode,
      message: `Referral code ${code} applied! Your personal 10%-off coupon is ${couponCode} (30-day validity, single use; final price stays at least ₹49 per policy).`,
    }, { status: 201 });
  } catch (err) {
    return jsonError(err, requestId);
  }
}
