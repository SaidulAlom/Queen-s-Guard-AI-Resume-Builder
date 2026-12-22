import type { Metadata } from 'next';
import Link from 'next/link';
import { MarketingShell } from '@/components/public/marketing-shell';
import { PricingSection } from '@/components/pricing-section';
import { PlanComparisonTable } from '@/components/public/plan-comparison-table';
import { getAppSettingValue } from '@/lib/settings';
import { getMinimumPayablePaise } from '@/lib/billing/checkout';
import { getActivePlans } from '@/lib/settings';
import { formatPaiseInr } from '@/lib/billing/pricing';
import { publicMetadata } from '@/lib/seo';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = publicMetadata({
  title: 'Pricing — Free Basic PDF, One-Time Resume Unlock & Pro Plans',
  description: 'Honest INR pricing for QueensGuard Resume: free basic PDF downloads forever, a one-time Premium Resume Download for one resume, and Pro monthly or annual plans. Prices from live database.',
  path: '/pricing',
});

export default async function PricingPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const resumeId = typeof sp.resumeId === 'string' && /^[0-9a-f-]{36}$/i.test(sp.resumeId) ? sp.resumeId : undefined;
  const [plans, minPaise, billingCfg] = await Promise.all([
    getActivePlans(),
    getMinimumPayablePaise(),
    getAppSettingValue<{ gstRegistered?: boolean }>('billing', { gstRegistered: false }),
  ]);

  return (
    <MarketingShell>
      <section className="border-b border-slate-200 bg-white py-12 text-center dark:border-slate-800 dark:bg-slate-900">
        <div className="mx-auto max-w-3xl px-4 sm:px-6">
          <h1 className="text-3xl font-extrabold tracking-tight sm:text-4xl">Simple pricing — pay once if you want</h1>
          <p className="mt-4 text-base text-slate-600 dark:text-slate-300">
            Write and edit unlimited text manually for free. Download a basic PDF for free. Only pay when you want Pro styled exports, DOCX files, or more monthly AI credits.
          </p>
          <p className="mt-3 text-xs text-slate-500">
            GST: {billingCfg.gstRegistered ? 'GST-registered seller setting enabled' : 'Operator is NOT GST-registered (<code>gstRegistered: false</code>), so no GST is added or itemised'} · Minimum final payable after coupons: {formatPaiseInr(minPaise)} (enforced in payment SQL).
          </p>
        </div>
      </section>

      <section className="py-12">
        <div className="mx-auto max-w-7xl px-4 sm:px-6">
          <PricingSection showCoupon resumeId={resumeId} preselectResume={resumeId} />
          <div className="mt-12"><PlanComparisonTable plans={plans} /></div>

          <div className="mx-auto mt-12 max-w-4xl rounded-xl border border-slate-200 bg-white p-6 text-sm leading-relaxed text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
            <h2 className="mb-3 text-lg font-bold text-slate-900 dark:text-white">Plan rules we keep unambiguous</h2>
            <ul className="list-disc space-y-2 pl-5">
              <li><strong>Lifetime means the lifetime of the product</strong> for the exact resume you unlock with Premium Resume Download — NOT lifetime access to all of your future resumes, and not lifetime AI credits.</li>
              <li><strong>Credit pools reset monthly</strong> on Pro monthly/annual allowances to the monthly allotment (they do not roll over). Starter credits (15 on free signup, topped up once from guest 5 to 15) are a one-time lifetime allowance per person/account, not monthly.</li>
              <li><strong>AI credits are only spent</strong> on successful AI generations — typing, editing, saving, autosave, diff previews and rule-based deterministic ATS scoring are always free and spend 0 credits.</li>
              <li><strong>Non-renewing vs AutoPay:</strong> the checkout card shows the exact renewal label (<code>termsLine</code>, <code>renewalLabel</code>) from DB/config before you pay — never a pre-ticked auto-debit checkbox. Cancelling an AutoPay subscription takes 2 clicks on <Link href="/app/billing" className="text-[#1D4ED8] underline">Billing</Link> and keeps access till period end.</li>
              <li><strong>Verification before payment:</strong> buying a paid plan requires an account with a verified email address. If you start as a guest, you get a one-time <Link href="/app/billing" className="text-[#1D4ED8] underline">Guest upgrade link</Link> to convert your drafts safely.</li>
              <li><strong>Refunds (code policy):</strong> 7 days full refund if nothing was downloaded; duplicate charges always auto-refunded in full (even after downloads); proven technical failure reviewed by an admin with a recorded reason. Full refund revokes the entitlements granted by that order. See <Link href="/refunds" className="text-[#1D4ED8] underline">/refunds</Link>.</li>
            </ul>
          </div>
        </div>
      </section>
    </MarketingShell>
  );
}
