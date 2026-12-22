import Link from 'next/link';
import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { getCurrentUser } from '@/lib/auth';
import { createAdminSupabaseClient } from '@/lib/supabase/server';
import { adminMfaRequired, getAppSettingValue, getFeatureFlags } from '@/lib/settings';
import { isEmailConfigured } from '@/lib/email/resend';
import { CANNED_REPLIES_DEFAULT } from '@/lib/legal';
import { formatPaiseInr } from '@/lib/billing/pricing';
import { Alert } from '@/components/ui/alert';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  UsersPanel, RefundsPanel, PaymentsPanel, TemplatesPanel, CouponsPanel, FlagsPanel, SupportPanel, HealthPanel,
} from '@/components/admin/admin-client-panels';
import type { AdminUserRow, SupportTicketRow } from '@/components/admin/admin-client-panels';
import { attachUserEmailsAndCredits } from '@/lib/server-admin-users';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = {
  title: 'Admin console',
  robots: { index: false, follow: false },
};

const views = [
  { id: 'overview', label: 'Overview & metrics' },
  { id: 'users', label: 'Users' },
  { id: 'payments', label: 'Payments' },
  { id: 'refunds', label: 'Refunds' },
  { id: 'templates', label: 'Templates' },
  { id: 'coupons', label: 'Coupons' },
  { id: 'flags', label: 'Flags & limits' },
  { id: 'support', label: 'Support' },
  { id: 'health', label: 'Health & audit' },
] as const;

type ViewId = (typeof views)[number]['id'];

export default async function AdminPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const user = await getCurrentUser();
  if (!user || user.isAnonymous) redirect('/login?next=/admin');

  const admin = createAdminSupabaseClient();
  const { data: roles } = await admin.from('user_roles').select('role').eq('user_id', user.id).eq('role', 'admin');
  const isAdmin = Boolean(roles && roles.length > 0);

  if (!isAdmin) {
    return (
      <div className="mx-auto max-w-xl px-4 py-20">
        <Alert variant="danger" title="Administrator access required (HTTP 403 rule)">
          Your account is signed in, but it does not hold the <code>admin</code> role. Admin access is granted only in the database (<code>user_roles</code> table) and never through the browser.
        </Alert>
        <div className="mt-4 flex gap-3">
          <Button asChild variant="outline"><Link href="/app">Go to my resumes</Link></Button>
          <Button asChild variant="ghost"><Link href="/">Home</Link></Button>
        </div>
      </div>
    );
  }

  const mfaSettingOn = await adminMfaRequired();
  if (mfaSettingOn && user.aal !== 'aal2') {
    return (
      <div className="mx-auto max-w-xl px-4 py-20 space-y-4">
        <Alert variant="warning" title="Two-factor authentication (aal2) required for admin">
          You have the admin role, but this session is at <code>aal1</code>. For high-risk admin tools PRD Section 23 requires MFA (<code>admin_mfa_required</code> is ON in <code>app_settings</code>).
        </Alert>
        <Button asChild><Link href="/admin/mfa">Set up or verify 2FA to continue</Link></Button>
        <div className="text-xs text-slate-500"><Link href="/app" className="underline">Back to resumes</Link></div>
      </div>
    );
  }

  const rawView = typeof sp.view === 'string' ? sp.view : 'overview';
  const view: ViewId = (views.find((v) => v.id === rawView)?.id ?? 'overview') as ViewId;

  // Load core data (all queries live against Supabase DB via service role — never mock metrics).
  const [
    { count: totalProfiles }, { count: nonAnonProfiles }, { data: pays }, { data: subs }, { data: usageRows },
    { data: flagsRows }, { data: profRecent }, aiRuntime, billingCfg, flagsMap,
  ] = await Promise.all([
    admin.from('profiles').select('user_id', { count: 'exact', head: true }),
    admin.from('profiles').select('user_id', { count: 'exact', head: true }).is('guest_expires_at', null),
    admin.from('payments').select('id, order_id, amount_paise, refunded_amount_paise, status, is_test, user_id, captured_at, created_at').limit(5000),
    admin.from('subscriptions').select('id, order_id, status, current_period_end, provider_mode, cancel_at_period_end, plan_id, plans(price_paise, billing_interval)').in('status', ['active', 'trialing']).limit(2000),
    admin.from('ai_usage').select('cost_paise, latency_ms, status, created_at').limit(10000),
    admin.from('feature_flags').select('key, enabled, rollout_percent').order('key'),
    admin.from('profiles').select('user_id, name, status, created_at, referral_code').order('created_at', { ascending: false }).limit(30),
    getAppSettingValue<{ dailySpendCapPaise?: number }>('ai_runtime', { dailySpendCapPaise: 5000 }),
    getAppSettingValue<{ gstRegistered?: boolean }>('billing', { gstRegistered: false }),
    getFeatureFlags(),
  ]);

  const paymentsAll = pays ?? [];
  const livePayments = paymentsAll.filter((p) => !p.is_test);
  const testPayments = paymentsAll.filter((p) => p.is_test);
  const netLiveRevenuePaise = livePayments.reduce((s, p) => s + (['captured', 'partially_refunded', 'refunded'].includes(String(p.status)) ? Math.max(0, Number(p.amount_paise) - Number(p.refunded_amount_paise || 0)) : 0), 0);
  const testSimVolumePaise = testPayments.reduce((s, p) => s + (['captured', 'partially_refunded'].includes(String(p.status)) ? Math.max(0, Number(p.amount_paise) - Number(p.refunded_amount_paise || 0)) : 0), 0);
  const payingUserIds = new Set(livePayments.filter((p) => p.user_id && ['captured', 'partially_refunded'].includes(String(p.status))).map((p) => String(p.user_id)));
  const testOrderIds = new Set(paymentsAll.filter((p) => p.is_test && p.order_id).map((p) => String(p.order_id)));
  const totalUsersNum = nonAnonProfiles ?? 0;
  const conversionPct = totalUsersNum > 0 ? ((payingUserIds.size / totalUsersNum) * 100).toFixed(1) + '%' : '— (0 accounts)';
  const arpuPaise = payingUserIds.size > 0 ? Math.round(netLiveRevenuePaise / payingUserIds.size) : 0;

  const nowMs = currentEpochMs();
  const activeSubsNow = (subs ?? []).filter((s) => !s.current_period_end || Date.parse(String(s.current_period_end)) > nowMs);
  const autoPayMrrPaise = activeSubsNow.filter((s) => s.provider_mode === 'razorpay' && (!s.order_id || !testOrderIds.has(String(s.order_id)))).reduce((s, r) => {
    const pl = (r.plans as unknown as { price_paise?: number; billing_interval?: string } | null);
    if (!pl || !pl.price_paise) return s;
    return s + (pl.billing_interval === 'year' ? Math.round(pl.price_paise / 12) : pl.price_paise);
  }, 0);
  const fixedTermActiveCount = activeSubsNow.filter((s) => s.provider_mode === 'fixed_term').length;

  const usageAll = usageRows ?? [];
  const aiCostTotalPaise = usageAll.reduce((s, u) => s + Number(u.cost_paise || 0), 0);
  const todayStart = istTodayStartMs();
  const aiCostTodayPaise = usageAll.filter((u) => Date.parse(String(u.created_at)) >= todayStart).reduce((s, u) => s + Number(u.cost_paise || 0), 0);
  const aiCapPaise = Number(aiRuntime.dailySpendCapPaise || 5000);
  const aiCapPct = aiCapPaise > 0 ? Math.round((aiCostTodayPaise / aiCapPaise) * 100) : 0;


  // Shared small bundles for tabs that need extra tables:
  let usersInitial: AdminUserRow[] = [];
  if (view === 'users' || view === 'overview') {
    usersInitial = await attachUserEmailsAndCredits((profRecent ?? []) as Parameters<typeof attachUserEmailsAndCredits>[0], admin);
  }

  let extraContent: React.ReactNode = null;
  if (view === 'payments') {
    const [{ data: pAll }, { data: oAll }] = await Promise.all([
      admin.from('payments').select('id, razorpay_payment_id, method, amount_paise, refunded_amount_paise, status, is_test, captured_at, user_id, order_id').order('created_at', { ascending: false }).limit(100),
      admin.from('orders').select('id, receipt, amount_paise, discount_paise, checkout_kind, status, downloaded_at').order('created_at', { ascending: false }).limit(100),
    ]);
    extraContent = <PaymentsPanel payments={pAll ?? []} orders={oAll ?? []} />;
  } else if (view === 'refunds') {
    const { data: refRows } = await admin.from('refunds').select('id, payment_id, order_id, user_id, amount_paise, status, reason, auto_approved, created_at').order('created_at', { ascending: false }).limit(100);
    extraContent = <RefundsPanel refunds={refRows ?? []} />;
  } else if (view === 'templates') {
    const { data: tRows } = await admin.from('resume_templates').select('id, slug, name, class, layout, tier, is_mvp, active').order('sort_order');
    extraContent = <TemplatesPanel templates={tRows ?? []} />;
  } else if (view === 'coupons') {
    const { data: cRows } = await admin.from('coupons').select('*').order('created_at', { ascending: false }).limit(100);
    extraContent = <CouponsPanel coupons={cRows ?? []} />;
  } else if (view === 'flags') {
    extraContent = <FlagsPanel flags={flagsRows ?? []} aiCapPaise={aiCapPaise} aiSpentTodayPaise={aiCostTodayPaise} gstRegistered={Boolean(billingCfg.gstRegistered)} />;
  } else if (view === 'support') {
    const { data: tRows } = await admin.from('support_tickets').select('id, user_id, contact_email, name, category, subject, message, status, admin_reply, created_at').order('created_at', { ascending: false }).limit(100);
    extraContent = <SupportPanel tickets={(tRows ?? []) as SupportTicketRow[]} cannedReplies={CANNED_REPLIES_DEFAULT} emailConfigured={isEmailConfigured()} />;
  } else if (view === 'health') {
    const [{ data: jRows }, { data: evRows }, { data: auditRows }] = await Promise.all([
      admin.from('jobs').select('id, type, status, attempts, max_attempts, last_error_code, run_at, updated_at').order('updated_at', { ascending: false }).limit(60),
      admin.from('payment_events').select('id, event_id, event_type, status, created_at, processed_at').order('created_at', { ascending: false }).limit(20),
      admin.from('audit_logs').select('id, actor_type, action, target_type, metadata, created_at').order('created_at', { ascending: false }).limit(25),
    ]);
    extraContent = (
      <div className="space-y-6">
        <HealthPanel jobs={jRows ?? []} />
        <Card>
          <CardHeader><CardTitle>Recent webhook events (<code>payment_events</code>)</CardTitle></CardHeader>
          <CardContent>
            {(evRows ?? []).length === 0 ? <p className="text-sm text-slate-500">No webhook events processed yet.</p> : (
              <ul className="space-y-1 text-xs">{(evRows ?? []).map((e) => <li key={e.id as string} className="flex justify-between border-b py-1"><span className="font-mono">{String(e.event_type)} · {String(e.event_id ?? '').slice(0, 22)}</span><span>{String(e.status)}</span></li>)}</ul>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Append-only audit log (latest 25 — never editable)</CardTitle></CardHeader>
          <CardContent>
            {(auditRows ?? []).length === 0 ? <p className="text-sm text-slate-500">No audit entries yet.</p> : (
              <ul className="space-y-2 text-xs">
                {(auditRows ?? []).map((a) => (
                  <li key={a.id as string} className="rounded bg-slate-50 p-2 dark:bg-slate-800">
                    <span className="font-semibold">{String(a.action)}</span> ({String(a.actor_type)}) · target {String(a.target_type || '—')} · reason: {String((a.metadata as Record<string, unknown>)?.reason || '—')} · {String(a.created_at).slice(0, 19)}
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>
    );
  }

  const failedJobsCount = (await admin.from('jobs').select('id', { count: 'exact', head: true }).eq('status', 'failed')).count ?? 0;
  const aiFlagOn = flagsMap.ai_enabled !== false;

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950">
      <header className="border-b border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-3">
            <Link href="/admin" className="font-bold text-lg">QueensGuard Admin</Link>
            <Badge variant={user.aal === 'aal2' ? 'default' : 'warning'}>{user.aal === 'aal2' ? 'MFA aal2 verified' : 'MFA not enforced by DB setting'}</Badge>
            <Badge variant="neutral">Role: admin</Badge>
          </div>
          <div className="flex items-center gap-3 text-xs font-medium">
            <Link href="/admin/mfa" className="text-[#1D4ED8] underline">2FA settings</Link>
            <Link href="/app" className="text-slate-700 dark:text-slate-200">User workspace</Link>
            <Link href="/" className="text-slate-700 dark:text-slate-200">Public site</Link>
          </div>
        </div>
        <nav aria-label="Admin views" className="mx-auto flex max-w-7xl flex-wrap gap-1 px-4 pb-3">
          {views.map((v) => (
            <Link key={v.id} href={`/admin?view=${v.id}`} className={`rounded-md px-3 py-2 text-xs font-semibold ${view === v.id ? 'bg-[#1D4ED8] text-white' : 'bg-slate-100 text-slate-700 hover:bg-blue-50 dark:bg-slate-800 dark:text-slate-200'}`}>
              {v.label}
            </Link>
          ))}
        </nav>
      </header>

      <main className="mx-auto max-w-7xl space-y-6 px-4 py-6">
        {aiCapPct >= 70 ? (
          <Alert variant="warning" title={`AI spend alert: ${aiCapPct}% of daily cap used`}>
            Today&apos;s estimated AI spend is {formatPaiseInr(aiCostTodayPaise)} of the {formatPaiseInr(aiCapPaise)} daily cap. Free-user AI stops at 100% of cap (PRD §22 &amp; §23A).
          </Alert>
        ) : null}
        {failedJobsCount > 0 ? (
          <Alert variant="danger" title={`${failedJobsCount} jobs in failed state`}>
            Open <Link href="/admin?view=health" className="underline">Health &amp; audit</Link> to inspect and retry failed jobs.
          </Alert>
        ) : null}

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <MetricCard label="Registered non-anon accounts" value={String(totalUsersNum)} sub={`Total profiles (incl. guests): ${totalProfiles ?? 0}`} />
          <MetricCard label="Active AutoPay MRR (formula)" value={formatPaiseInr(autoPayMrrPaise)} sub={`Active monthly + annual÷12 · Non-renewing passes active: ${fixedTermActiveCount} (never counted in MRR)`} />
          <MetricCard label="Net live revenue (excludes simulator)" value={formatPaiseInr(netLiveRevenuePaise)} sub={`Simulator test volume (is_test=true, not revenue): ${formatPaiseInr(testSimVolumePaise)}`} />
          <MetricCard label="Conversion & ARPU (live)" value={`${conversionPct} · ${formatPaiseInr(arpuPaise)}`} sub={`Paying users (non-test): ${payingUserIds.size} · conversion = paying ÷ registered`} />
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4 text-xs">
          <Card><CardContent className="p-4"><p className="text-slate-500">AI cost (all recorded usage)</p><p className="mt-1 text-xl font-bold">{formatPaiseInr(aiCostTotalPaise)}</p><p className="mt-1 text-slate-500">AI flag enabled: {aiFlagOn ? 'yes' : 'no'}</p></CardContent></Card>
          <Card><CardContent className="p-4"><p className="text-slate-500">AI cost today (IST) / daily cap</p><p className="mt-1 text-xl font-bold">{formatPaiseInr(aiCostTodayPaise)} / {formatPaiseInr(aiCapPaise)}</p><p className="mt-1 text-slate-500">Cap usage: {aiCapPct}%</p></CardContent></Card>
          <Card><CardContent className="p-4"><p className="text-slate-500">Revenue minus AI API cost*</p><p className="mt-1 text-xl font-bold">{formatPaiseInr(netLiveRevenuePaise - aiCostTotalPaise)}</p><p className="mt-1 text-slate-500">*Not net profit (excludes gateway fees, hosting, salaries)</p></CardContent></Card>
          <Card><CardContent className="p-4"><p className="text-slate-500">Data integrity</p><p className="mt-1 text-sm font-semibold text-slate-700 dark:text-slate-200">All numbers above are live DB queries.</p><p className="mt-1 text-slate-500">Simulated test payments are separated out of revenue.</p></CardContent></Card>
        </div>

        {view === 'overview' ? (
          <Card>
            <CardHeader><CardTitle>Overview — how metrics are computed (PRD §23)</CardTitle></CardHeader>
            <CardContent className="space-y-2 text-sm text-slate-600 dark:text-slate-300">
              <p>• <strong>MRR</strong> = active monthly AutoPay plan value + annual AutoPay value ÷ 12, excluding one-time sales and non-renewing fixed-term passes. Currently all subscriptions locally are fixed-term passes (or 0 subs), so AutoPay MRR is shown honestly as {formatPaiseInr(autoPayMrrPaise)}.</p>
              <p>• <strong>Net live revenue</strong> sums captured/partially-refunded payments with <code>is_test=false</code> minus refunded amounts. Simulator payments have <code>is_test=true</code> and never inflate revenue.</p>
              <p>• <strong>Conversion</strong> = distinct users with non-test captured payments ÷ non-anonymous registered profiles. <strong>ARPU</strong> = net live revenue ÷ paying users.</p>
              <p>• Use the tabs above to manage users, payments/refunds, templates, coupons, feature flags, support tickets and health/audit.</p>
            </CardContent>
          </Card>
        ) : null}

        {view === 'users' ? <UsersPanel initialUsers={usersInitial} /> : null}
        {extraContent}
      </main>
    </div>
  );
}

function istTodayStartMs(): number {
  const ist = new Date(Date.now() + (5.5 * 3600_000));
  return Date.parse(`${ist.toISOString().slice(0, 10)}T00:00:00+05:30`);
}

function MetricCard({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <Card>
      <CardContent className="p-4">
        <p className="text-xs text-slate-500">{label}</p>
        <p className="mt-1 text-xl font-bold tracking-tight text-slate-900 dark:text-white">{value}</p>
        <p className="mt-1 text-[11px] leading-relaxed text-slate-500">{sub}</p>
      </CardContent>
    </Card>
  );
}

function currentEpochMs(): number { return Date.now(); }
