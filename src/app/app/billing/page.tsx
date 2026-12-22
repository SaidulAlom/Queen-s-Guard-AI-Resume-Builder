import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getCurrentUser } from '@/lib/auth';
import { createAdminSupabaseClient } from '@/lib/supabase/server';
import { getAppSettingValue, loadUserEntitlements } from '@/lib/settings';
import { isRazorpayLiveConfigured, isTestSimulatorAllowed } from '@/lib/billing/checkout';
import { computeEffectiveSubscriptionState, isEntitlementActive } from '@/lib/billing/entitlements';
import { decideRefundEligibility, type RefundReasonType } from '@/lib/billing/payment-policy';
import { Alert } from '@/components/ui/alert';
import { GuestUpgradeCard } from '@/components/auth/guest-upgrade';
import { BillingClient } from '@/components/billing/billing-client';
import { PricingSection } from '@/components/pricing-section';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Billing & plans' };

export default async function BillingPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const user = await getCurrentUser();
  if (!user) redirect('/login?next=/app/billing');

  const admin = createAdminSupabaseClient();
  const [{ data: subs }, { data: orders }, { data: invoices }, { data: payments }, { data: refunds }, entRows, billingCfg] = await Promise.all([
    admin.from('subscriptions').select('id, plan_id, status, provider_mode, current_period_start, current_period_end, cancel_at_period_end, grace_until, razorpay_subscription_id, plans(name, price_paise, billing_interval, kind, code)').eq('user_id', user.id).order('created_at', { ascending: false }).limit(50),
    admin.from('orders').select('id, amount_paise, subtotal_paise, discount_paise, status, checkout_kind, access_days, paid_at, downloaded_at, resume_id, created_at, plans(name, code)').eq('user_id', user.id).order('created_at', { ascending: false }).limit(50),
    admin.from('invoices').select('id, number, total_paise, gst_paise, is_test, issued_at, financial_year').eq('user_id', user.id).order('issued_at', { ascending: false }).limit(50),
    admin.from('payments').select('id, order_id, amount_paise, refunded_amount_paise, status, captured_at, is_test, razorpay_payment_id').eq('user_id', user.id).order('created_at', { ascending: false }).limit(50),
    admin.from('refunds').select('id, payment_id, amount_paise, status, reason, created_at').eq('user_id', user.id).order('created_at', { ascending: false }).limit(50),
    loadUserEntitlements(user.id),
    getAppSettingValue<{ gstRegistered?: boolean }>('billing', { gstRegistered: false }),
  ]);

  const subState = computeEffectiveSubscriptionState((subs ?? []) as never);
  const activeFeatures = [...new Set(entRows.filter((r) => isEntitlementActive(r)).map((r) => r.feature))];

  const reasonTypes: RefundReasonType[] = ['nothing_downloaded'];
  const payables = (payments ?? []).map((p) => {
    const ord = (orders ?? []).find((o) => o.id === p.order_id);
    const reasonType = reasonTypes[0]!;
    const decision = decideRefundEligibility({
      paymentStatus: p.status as string,
      amountPaise: p.amount_paise as number,
      alreadyRefundedPaise: (p.refunded_amount_paise as number) || 0,
      capturedAt: (p.captured_at as string | null) ?? null,
      orderDownloadedAt: (ord?.downloaded_at as string | null) ?? null,
      reasonType,
    });
    return { ...p, orderDownloadedAt: ord?.downloaded_at ?? null, previewRefundPaise: decision.refundablePaise };
  });

  const simulatorActive = !isRazorpayLiveConfigured() && isTestSimulatorAllowed();
  const preselect = typeof sp.resumeId === 'string' ? sp.resumeId : null;

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold">Billing &amp; plans</h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">Prices, entitlements, renewal dates and GST status come live from our database. Cancel in two clicks.</p>
      </div>

      {simulatorActive ? (
        <Alert variant="warning" title="LOCAL SIMULATOR MODE — NO REAL MONEY MOVES">
          Razorpay keys (<code>RAZORPAY_KEY_ID</code>/<code>RAZORPAY_KEY_SECRET</code>) are not configured on this server. Buying below runs our real database order/entitlement/invoice pipeline via a clearly labelled <strong>test simulator</strong> (<code>is_test=true</code> invoices carry a TEST banner and are never counted as real revenue).
        </Alert>
      ) : null}

      {user.isAnonymous ? (
        <div className="space-y-4 rounded-xl border border-blue-200 bg-blue-50/40 p-4 dark:border-slate-800 dark:bg-slate-900">
          <Alert variant="warning" title="Guest account — sign in or create an account before buying">
            Purchases require a verified email account (so your paid unlock belongs to you forever and can be refunded safely). Creating an account keeps all your current guest resumes and brings your lifetime free credits to 15.
          </Alert>
          <GuestUpgradeCard />
        </div>
      ) : null}

      <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900" id="status">
        <h2 className="text-lg font-semibold">Current access &amp; active entitlements</h2>
        <div className="mt-3 grid gap-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-lg bg-slate-50 p-3 dark:bg-slate-800">
            <p className="text-xs text-slate-500">Paid plan status</p>
            <p className="mt-1 font-semibold">{subState.hasActivePro ? (subState.inGrace ? 'Active — in 3-day grace period' : 'Active pass / subscription') : 'Free plan (basic)'}</p>
          </div>
          <div className="rounded-lg bg-slate-50 p-3 dark:bg-slate-800">
            <p className="text-xs text-slate-500">Access valid until</p>
            <p className="mt-1 font-semibold">{subState.nextEnd ? new Date(subState.nextEnd).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }) : 'Lifetime resume grants stay forever'}</p>
          </div>
          <div className="rounded-lg bg-slate-50 p-3 dark:bg-slate-800 sm:col-span-2">
            <p className="text-xs text-slate-500">Unlocked features (verified from <code>entitlements</code> table)</p>
            <p className="mt-1 font-semibold">{activeFeatures.length ? activeFeatures.map((f) => f.replace(/_/g, ' ')).join(', ') : 'Free PDF on 3 free templates, ATS checks, manual builder'}</p>
          </div>
        </div>
        {user.isAnonymous ? null : (
          <p className="mt-3 text-xs text-slate-500">Signed in as {user.email} {user.emailVerified ? '(verified email)' : '— verify your email to unlock checkout.'}</p>
        )}
      </section>

      {!user.isAnonymous ? (
        <section>
          <h2 className="mb-4 text-lg font-semibold">Plans (live database prices &amp; terms)</h2>
          <PricingSection showCoupon resumeId={preselect} preselectResume={preselect} />
        </section>
      ) : null}

      {!user.isAnonymous ? (
        <BillingClient
          subscriptions={JSON.parse(JSON.stringify(subs ?? []))}
          orders={JSON.parse(JSON.stringify(orders ?? []))}
          invoices={invoices ?? []}
          payments={JSON.parse(JSON.stringify(payables))}
          refunds={refunds ?? []}
          gstRegistered={Boolean(billingCfg.gstRegistered)}
        />
      ) : null}

      <p className="text-xs text-slate-500">Questions about a charge? <Link href="/refunds" className="underline">Read our refund policy</Link> or <Link href="/contact" className="underline">contact support</Link>.</p>
    </div>
  );
}
