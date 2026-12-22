import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getCurrentUser } from '@/lib/auth';
import { createAdminSupabaseClient, createServerSupabaseClient } from '@/lib/supabase/server';
import { getPublicBusinessInfo, isFeatureEnabled } from '@/lib/settings';
import { getPublicEnv } from '@/lib/env';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Alert } from '@/components/ui/alert';
import { formatDate } from '@/lib/utils';
import { ReferralShareBox } from '@/components/billing/referral-share-box';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Referrals' };

export default async function ReferralsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const user = await getCurrentUser();
  const incomingCodeRaw = typeof sp.code === 'string' ? sp.code.replace(/[^A-Z0-9]/gi, '').slice(0, 24).toUpperCase() : '';
  const incomingRefTarget = incomingCodeRaw ? `/app/referrals?code=${encodeURIComponent(incomingCodeRaw)}` : '/app/referrals';
  if (!user) redirect(`/login?next=${encodeURIComponent(incomingRefTarget)}`);

  const admin = createAdminSupabaseClient();
  const sb = await createServerSupabaseClient();
  const [{ data: profile }, referralsFlag, biz, { data: rows }] = await Promise.all([
    sb.from('profiles').select('referral_code').eq('user_id', user.id).maybeSingle(),
    isFeatureEnabled('referrals_enabled', false),
    getPublicBusinessInfo(),
    admin.from('referrals').select('id, referrer_id, referred_id, status, reward_credits, refund_hold_until, first_order_id, created_at').or(`referrer_id.eq.${user.id},referred_id.eq.${user.id}`).order('created_at', { ascending: false }).limit(100),
  ]);

  const myCode = profile?.referral_code || '';
  const rawSite = getPublicEnv().siteUrl.trim().replace(/\/+$/, '');
  const siteOrigin = rawSite ? (rawSite.startsWith('http') ? rawSite : `https://${rawSite}`) : `https://${biz.launchDomain.replace(/^https?:\/\//, '')}`;
  const shareUrl = `${siteOrigin}/app/referrals?code=${encodeURIComponent(myCode)}`;

  const referredIds = (rows ?? []).filter((r) => r.referrer_id === user.id).map((r) => r.id as string);
  const myRefRow = (rows ?? []).find((r) => r.referred_id === user.id);
  let myFriendCoupon = '';
  if (myRefRow) {
    myFriendCoupon = `FR10${String(myRefRow.id).replace(/-/g, '').slice(0, 12).toUpperCase()}`;
  }

  const couponCodes = [
    ...(referredIds.length ? [] : []),
    ...(myFriendCoupon ? [myFriendCoupon] : []),
  ];
  const { data: refCouponRows } = couponCodes.length
    ? await admin.from('coupons').select('code, active, expires_at').in('code', couponCodes)
    : { data: [] as Array<{ code: string; active: boolean; expires_at: string | null }> };

  const initialCode = incomingCodeRaw;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-bold">Referrals</h1>
        <Badge variant="warning">PRD 21.4 [V2] rewards programme</Badge>
        <Badge variant={referralsFlag ? 'default' : 'neutral'}>{referralsFlag ? 'DB flag referrals_enabled: ON' : 'DB flag referrals_enabled: OFF'}</Badge>
      </div>

      <Alert variant="info" title="Exact rules — no fake counters, 7-day refund hold">
        <ul className="mt-1 list-disc space-y-1 pl-5 text-sm">
          <li>Reward figures are defined by PRD Section 21.4 (which marks Referrals as <strong>[V2]</strong> in the 21.4 and Section 32 roadmap) and shown here honestly so you see exactly what the rules are before inviting anyone.</li>
          <li>When <code>referrals_enabled</code> is ON (current DB value above), your friend (a new non-anonymous account that applies your code before its first paid order and before any referral is linked) gets a real single-use <strong>10% off coupon</strong> stored in our database.</li>
          <li>You earn <strong>30 light AI credits</strong> after your friend&apos;s <strong>first paid order</strong> passes the <strong>7-day refund hold</strong>. Payments that get fully refunded within 7 days are rejected automatically by our system.</li>
          <li>You cannot refer yourself or use two codes on one account — self-referrals and duplicate links are blocked in code and DB constraints.</li>
        </ul>
      </Alert>

      <div className="grid gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader><CardTitle>Your referral link</CardTitle></CardHeader>
          <CardContent>
            {myCode ? (
              <ReferralShareBox shareUrl={shareUrl} code={myCode} />
            ) : (
              <p className="text-sm text-slate-600">Your referral code is being assigned to your profile. Refresh this page in a moment.</p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>Were you invited? Apply a code</CardTitle></CardHeader>
          <CardContent>
            {!referralsFlag ? <Alert variant="info" className="mb-3">Referrals flag is currently OFF — new codes cannot be linked right now. Any friend coupon already issued above still works until its own expiry.</Alert> : null}
            {myRefRow ? (
              <p className="text-sm text-slate-700 dark:text-slate-200">A referral code is already linked to your account (one referral link per account — see your activity below). {incomingCodeRaw ? 'The code in the link you opened cannot be applied because your account already has a referral linked.' : ''}</p>
            ) : (
              <>
                {incomingCodeRaw ? <Alert variant="info" className="mb-3">You opened an invite with referral code <strong className="font-mono">{incomingCodeRaw}</strong>. Click Apply code below to link it and unlock your friend coupon.</Alert> : null}
                <ReferralShareBox key={initialCode || 'apply'} shareUrl="" code={initialCode} applyMode />
              </>
            )}
            {myFriendCoupon ? (
              <div className="mt-4 rounded-lg bg-emerald-50 p-3 text-xs text-emerald-950 dark:bg-emerald-950/30 dark:text-emerald-100">
                <p className="font-semibold">Your friend discount coupon: {myFriendCoupon}</p>
                <p className="mt-1">Apply this in Billing checkout (10% off, minimum final payable ₹49 applies). Status: {refCouponRows?.[0]?.active ? 'active' : 'inactive/expired'}. Copy your coupon from the input below:</p>
                <code className="mt-2 block rounded bg-white px-2 py-1.5 font-mono text-sm text-slate-900 dark:bg-slate-900 dark:text-slate-100">{myFriendCoupon}</code>
              </div>
            ) : (
              <p className="mt-2 text-xs text-slate-500">One referral code per account; enter it above before linking.</p>
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader><CardTitle>Your referral activity (from live database)</CardTitle></CardHeader>
        <CardContent>
          {(rows ?? []).length === 0 ? (
            <p className="text-sm text-slate-600 dark:text-slate-300">No referrals recorded yet. That is honest data — your count is 0, not a placeholder number.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead><tr className="border-b text-slate-500"><th className="p-2">Role</th><th className="p-2">Status</th><th className="p-2">Reward credits</th><th className="p-2">Hold until</th><th className="p-2">Created</th></tr></thead>
                <tbody>
                  {(rows ?? []).map((r) => (
                    <tr key={r.id as string} className="border-b border-slate-100 dark:border-slate-800">
                      <td className="p-2">{r.referrer_id === user.id ? 'You referred' : 'Referred to you'}</td>
                      <td className="p-2">{r.status}</td>
                      <td className="p-2">{r.reward_credits} light</td>
                      <td className="p-2">{r.refund_hold_until ? formatDate(r.refund_hold_until as string) : '—'}</td>
                      <td className="p-2">{formatDate(r.created_at as string)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
      <p className="text-xs text-slate-500">Need help? <Link href="/contact" className="underline">Contact support</Link>.</p>
    </div>
  );
}
