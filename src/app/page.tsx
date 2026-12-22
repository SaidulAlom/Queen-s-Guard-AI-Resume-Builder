import Link from 'next/link';
import type { Metadata } from 'next';
import { ArrowRight, Check, FileSearch, ShieldCheck, Sparkles, Lock } from 'lucide-react';
import { MarketingShell } from '@/components/public/marketing-shell';
import { PricingSection } from '@/components/pricing-section';
import { PlanComparisonTable } from '@/components/public/plan-comparison-table';
import { buildFaqItems } from '@/lib/content/faq';
import { getActivePlans } from '@/lib/settings';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { getPublicBusinessInfo, getTemplatesFromDb, getAppSettingValue } from '@/lib/settings';
import { formatPaiseInr } from '@/lib/billing/pricing';
import { HERO_ANCHOR, jsonLdString, publicMetadata } from '@/lib/seo';
import { ATS_DISCLAIMER } from '@/features/ats/scoring';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = publicMetadata({
  title: 'Resume Builder for India — Tailor Your Real Experience, Never Fake It',
  description: 'Free ATS-friendly resume builder for India. Tailor your real experience to any job description with fact-locked AI suggestions you approve line by line. Pay once if you want.',
  path: '/',
});

export default async function HomePage() {
  const [biz, templates, billingCfg, plansRows] = await Promise.all([
    getPublicBusinessInfo(),
    getTemplatesFromDb(false),
    getAppSettingValue<{ gstRegistered?: boolean }>('billing', { gstRegistered: false }),
    getActivePlans().catch(() => []),
  ]);
  const activeSix = templates.slice(0, 6);
  const freeTemplatesCount = activeSix.filter((t) => t.tier === 'free').length;
  const premiumPlan = plansRows.find((p) => p.code === 'premium_download');
  const origin = biz.launchDomain.startsWith('http') ? biz.launchDomain.replace(/\/$/, '') : `https://${biz.launchDomain.replace(/^https?:\/\//, '')}`;

  const orgLd = {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    name: biz.operator,
    url: origin,
    email: biz.supportEmail,
  };
  const webAppLd = {
    '@context': 'https://schema.org',
    '@type': ['SoftwareApplication', 'WebApplication'],
    name: 'QueensGuard Resume Builder',
    applicationCategory: 'BusinessApplication',
    operatingSystem: 'Web',
    url: origin,
    description: 'Resume builder for job seekers in India with fact-locked tailoring, deterministic ATS scoring and basic PDF downloads.',
    offers: (plansRows.length ? plansRows : []).map((p) => ({
      '@type': 'Offer',
      name: p.name,
      price: (p.price_paise / 100).toFixed(2),
      priceCurrency: 'INR',
    })),
  };

  return (
    <MarketingShell>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdString(orgLd) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdString(webAppLd) }} />

      {/* HERO */}
      <section data-testid="hero-section" className="relative overflow-hidden bg-white pb-16 pt-12 sm:pt-16 dark:bg-slate-900">
        <div className="mx-auto grid max-w-7xl items-center gap-10 px-4 sm:px-6 lg:grid-cols-[1.08fr_1fr]">
          <div>
            <div className="mb-5 flex flex-wrap items-center gap-2">
              <Badge variant="default">Built for job seekers in India</Badge>
              <Badge variant="neutral">18+ · English resumes at launch</Badge>
            </div>
            <h1 className="text-4xl font-extrabold leading-[1.12] tracking-tight text-slate-900 sm:text-5xl lg:text-[3.35rem] dark:text-white">
              {HERO_ANCHOR}
            </h1>
            <p className="mt-5 max-w-xl text-lg leading-relaxed text-slate-600 dark:text-slate-300">
              Edit by hand for free, or use fact-locked AI that suggests honest rewrites from your own experience — and asks you for missing facts instead of inventing employers, degrees or numbers.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Button asChild size="lg" className="min-h-12">
                <Link href="/app/new">Create free <ArrowRight className="ml-2 h-4 w-4" /></Link>
              </Button>
              <Button asChild size="lg" variant="outline" className="min-h-12">
                <Link href="/app?import=1"><FileSearch className="mr-2 h-4 w-4" /> Upload resume (PDF / DOCX)</Link>
              </Button>
              <Button asChild size="lg" variant="ghost" className="min-h-12">
                <Link href="/free-ats-checker">Free ATS score check →</Link>
              </Button>
            </div>
            <ul className="mt-7 space-y-2 text-sm text-slate-600 dark:text-slate-300">
              <li className="flex items-center gap-2"><Check className="h-4 w-4 shrink-0 text-[#15803D]" /> Start in the editor right away — no card, no sign-up needed to type</li>
              <li className="flex items-center gap-2"><Check className="h-4 w-4 shrink-0 text-[#15803D]" /> Free basic PDF download on free templates with an accuracy checkbox</li>
              <li className="flex items-center gap-2"><Check className="h-4 w-4 shrink-0 text-[#15803D]" /> Cancel in 2 clicks · 7-day full refund when nothing was downloaded</li>
            </ul>
          </div>

          {/* Honest product walkthrough mock — labelled interactive demo, not a fake testimonial */}
          <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 shadow-lg sm:p-6 dark:border-slate-700 dark:bg-slate-950" aria-label="Illustration of the tailoring diff preview">
            <div className="mb-3 flex items-center justify-between gap-2 text-xs font-medium text-slate-500">
              <span>Tailoring preview (illustrative example)</span>
              <span className="rounded bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-900">Sample data</span>
            </div>
            <div className="space-y-3 rounded-xl bg-white p-4 text-xs shadow-sm ring-1 ring-slate-200 sm:text-sm dark:bg-slate-900 dark:ring-slate-800">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Job post asks for</p>
              <div className="flex flex-wrap gap-1.5">
                <span className="rounded-full bg-blue-50 px-2.5 py-1 text-xs font-medium text-blue-800">Excel reporting</span>
                <span className="rounded-full bg-blue-50 px-2.5 py-1 text-xs font-medium text-blue-800">Inventory reconciliation</span>
                <span className="rounded-full bg-red-50 px-2.5 py-1 text-xs font-medium text-red-700 line-through decoration-red-400">AWS cloud (not in your facts — left out)</span>
              </div>
              <div className="border-t pt-3">
                <p className="text-xs font-semibold text-slate-500">Suggested rewrite (draft — you approve)</p>
                <p className="mt-1.5 rounded bg-red-50 px-2.5 py-2 text-red-800 line-through dark:bg-red-950/40 dark:text-red-300">Responsible for keeping records updated in the store.</p>
                <p className="mt-1.5 rounded bg-green-50 px-2.5 py-2 font-medium text-green-900 dark:bg-green-950/40 dark:text-green-100">Recorded daily stock updates in Excel and matched store ledger entries with warehouse receipts.</p>
                <p className="mt-2 flex items-start gap-1.5 text-[11px] text-slate-500"><Lock className="mt-0.5 h-3 w-3 shrink-0 text-[#15803D]" /> Grounded only in facts you entered. Number “12% faster” was omitted because you never wrote a number.</p>
              </div>
              <div className="flex flex-wrap gap-2 pt-1">
                <span className="rounded-md bg-[#1D4ED8] px-2.5 py-1.5 text-[11px] font-semibold text-white">Approve this change</span>
                <span className="rounded-md border border-slate-300 px-2.5 py-1.5 text-[11px] font-semibold dark:border-slate-700">Skip</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* THREE STEPS */}
      <section className="border-y border-slate-200 bg-slate-50 py-14 dark:border-slate-800 dark:bg-slate-950">
        <div className="mx-auto max-w-7xl px-4 sm:px-6">
          <h2 className="text-center text-2xl font-bold sm:text-3xl">How it works — honest by design</h2>
          <p className="mx-auto mt-2 max-w-2xl text-center text-sm text-slate-600 dark:text-slate-300">Manual typing is 100% unlimited. No plan is ever needed to write your own words.</p>
          <div className="mt-8 grid gap-6 md:grid-cols-3">
            <Card>
              <CardContent className="space-y-3 p-6">
                <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-blue-50 text-[#1D4ED8]"><Sparkles className="h-5 w-5" /></div>
                <h3 className="text-lg font-semibold">1. Start your way</h3>
                <p className="text-sm text-slate-600 dark:text-slate-300">Choose Fresher, Experienced or Career switch — or upload your PDF/DOCX (≤5 MB, ≤10 pages) and review what was extracted before applying.</p>
                <Link href="/app/new" className="text-sm font-semibold text-[#1D4ED8] underline">Start in editor →</Link>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="space-y-3 p-6">
                <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-emerald-50 text-[#15803D]"><ShieldCheck className="h-5 w-5" /></div>
                <h3 className="text-lg font-semibold">2. Tailor with facts locked</h3>
                <p className="text-sm text-slate-600 dark:text-slate-300">Paste a job description to see what you match and what you honestly lack. Every AI suggestion shows a before/after diff citing your Fact Ledger.</p>
                <Link href="/features" className="text-sm font-semibold text-[#1D4ED8] underline">See how fact-locking works →</Link>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="space-y-3 p-6">
                <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-amber-50 text-[#B45309]"><FileSearch className="h-5 w-5" /></div>
                <h3 className="text-lg font-semibold">3. Check ATS &amp; download</h3>
                <p className="text-sm text-slate-600 dark:text-slate-300">Run the deterministic ATS readiness score (same input = same score) and download a selectable-text PDF — free on basic layout.</p>
                <Link href="/free-ats-checker" className="text-sm font-semibold text-[#1D4ED8] underline">Try free ATS check →</Link>
              </CardContent>
            </Card>
          </div>
          <p className="mt-6 text-center text-xs text-slate-500">{ATS_DISCLAIMER}</p>
        </div>
      </section>

      {/* TEMPLATES PREVIEW */}
      <section className="bg-white py-14 dark:bg-slate-900">
        <div className="mx-auto max-w-7xl px-4 sm:px-6">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <h2 className="text-2xl font-bold sm:text-3xl">{activeSix.length} clean layouts ({freeTemplatesCount} Free, {activeSix.length - freeTemplatesCount} Pro)</h2>
              <p className="mt-2 max-w-2xl text-sm text-slate-600 dark:text-slate-300">ATS templates are single-column by design so parsers read them in order. Pro layouts look sharp too — and always let you switch back to the free basic PDF layout.</p>
            </div>
            <Button asChild variant="outline"><Link href="/templates">Browse templates</Link></Button>
          </div>
          <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {activeSix.map((t) => (
              <Link key={t.slug} href={`/templates/${t.slug}`} className="flex flex-col justify-between rounded-xl border border-slate-200 p-5 transition hover:border-[#1D4ED8] hover:shadow-sm dark:border-slate-700">
                <div>
                  <div className="mb-2 flex items-center gap-2">
                    <Badge variant={t.tier === 'pro' ? 'pro' : 'free'}>{t.tier === 'pro' ? 'Pro' : 'Free'}</Badge>
                    <Badge variant="neutral">{t.class === 'ATS' ? 'ATS' : 'Visual'}</Badge>
                  </div>
                  <h3 className="font-semibold text-slate-900 dark:text-white">{t.name}</h3>
                  <p className="mt-1 text-xs text-slate-500">{t.tagline || t.description}</p>
                </div>
                <span className="mt-3 text-xs font-semibold text-[#1D4ED8]">Preview layout →</span>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* PRICING */}
      <section className="border-t border-slate-200 py-14 dark:border-slate-800">
        <div className="mx-auto max-w-7xl px-4 sm:px-6">
          <div className="mb-6 text-center">
            <h2 className="text-2xl font-bold sm:text-3xl">Simple pricing — pay once if you want</h2>
            <p className="mx-auto mt-2 max-w-2xl text-sm text-slate-600 dark:text-slate-300">
              Prices come straight from our live database, never hardcoded in ads. GST charged? {billingCfg.gstRegistered ? 'Yes (registered seller settings)' : 'No — operator is not GST-registered right now'}.
              {premiumPlan ? ` Unlock one resume forever for ${formatPaiseInr(premiumPlan.price_paise)}.` : ''}
            </p>
          </div>
          <PricingSection showCoupon={false} />
          <div className="mt-10">
            <PlanComparisonTable plans={plansRows} />
          </div>
        </div>
      </section>

      {/* HOME FAQ */}
      <section className="bg-white py-14 dark:bg-slate-900">
        <div className="mx-auto max-w-4xl px-4 sm:px-6">
          <h2 className="mb-6 text-center text-2xl font-bold sm:text-3xl">Questions before you start?</h2>
          <HomeFaq plans={plansRows} gst={Boolean(billingCfg.gstRegistered)} />
          <p className="mt-6 text-center text-xs"><Link href="/faq" className="font-semibold text-[#1D4ED8] underline">Read all FAQs →</Link></p>
        </div>
      </section>

      {/* TRUST & LINKS */}
      <section className="bg-slate-100 py-12 dark:bg-slate-900">
        <div className="mx-auto max-w-7xl px-4 text-center text-sm sm:px-6">
          <h2 className="text-lg font-bold">Honest promises we keep in code, not marketing slogans</h2>
          <p className="mx-auto mt-3 max-w-3xl text-xs leading-relaxed text-slate-600 dark:text-slate-300">
            No fake testimonials, no fake user counts, no countdown timers, no pre-ticked subscription renewals. Your resume content is never sold to advertisers, never used to train external models without explicit opt-in, and never shown to other users. You are 18+ when you use this service.
          </p>
          <div className="mt-5 flex flex-wrap justify-center gap-x-6 gap-y-2 text-xs font-semibold text-[#1D4ED8]">
            <Link href="/faq" className="underline">FAQ</Link>
            <Link href="/guides/fresher-resume-india" className="underline">Fresher resume guide</Link>
            <Link href="/resume-examples" className="underline">Fictional sample resumes</Link>
            <Link href="/for-colleges" className="underline">For colleges (pilot)</Link>
            <Link href="/refunds" className="underline">Refund policy</Link>
            <Link href="/privacy" className="underline">Privacy &amp; retention</Link>
          </div>
        </div>
      </section>
    </MarketingShell>
  );
}


function HomeFaq({ plans, gst }: { plans: Parameters<typeof buildFaqItems>[0]; gst: boolean }) {
  const items = buildFaqItems(plans, gst).slice(0, 5);
  return (
    <div className="space-y-3">
      {items.map((it) => (
        <details key={it.question} className="rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950">
          <summary className="cursor-pointer font-semibold text-slate-900 dark:text-white">{it.question}</summary>
          <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">{it.answer}</p>
        </details>
      ))}
    </div>
  );
}
