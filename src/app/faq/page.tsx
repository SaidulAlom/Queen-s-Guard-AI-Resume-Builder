import type { Metadata } from 'next';
import Link from 'next/link';
import { MarketingShell } from '@/components/public/marketing-shell';
import { SearchableFaq } from '@/components/public/public-tools';
import { Card, CardContent } from '@/components/ui/card';
import { buildFaqItems } from '@/lib/content/faq';
import { getActivePlans } from '@/lib/settings';
import { getAppSettingValue } from '@/lib/settings';
import { jsonLdString, publicMetadata } from '@/lib/seo';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = publicMetadata({
  title: 'FAQ — Pricing, Free PDFs, Fact-Locked AI, Privacy & Refunds',
  description: 'Clear answers on free resume downloads, Pro and Premium Resume Download prices from our live database, refunds, cancellation, AI consent and data deletion.',
  path: '/faq',
});

export default async function FaqPage() {
  const [plans, billingCfg] = await Promise.all([
    getActivePlans(),
    getAppSettingValue<{ gstRegistered?: boolean }>('billing', { gstRegistered: false }),
  ]);
  const items = buildFaqItems(plans, Boolean(billingCfg.gstRegistered));

  const faqLd = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: items.map((it) => ({
      '@type': 'Question',
      name: it.question,
      acceptedAnswer: { '@type': 'Answer', text: it.answer },
    })),
  };

  return (
    <MarketingShell>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdString(faqLd) }} />
      <section className="border-b border-slate-200 bg-white py-12 dark:border-slate-800 dark:bg-slate-900">
        <div className="mx-auto max-w-4xl px-4 sm:px-6">
          <h1 className="text-3xl font-extrabold tracking-tight sm:text-4xl">Frequently asked questions</h1>
          <p className="mt-3 text-base text-slate-600 dark:text-slate-300">
            Prices in these answers are inserted live from our plans database — never typed as hardcoded estimates. Answers on the website are written by our team; an AI assistant answering only from FAQs is [V2].
          </p>
        </div>
      </section>
      <div className="mx-auto max-w-4xl space-y-8 px-4 py-10 sm:px-6">
        <SearchableFaq items={items} />
        <Card>
          <CardContent className="flex flex-wrap items-center justify-between gap-4 p-6 text-sm">
            <div>
              <p className="font-semibold">Didn’t find your question?</p>
              <p className="mt-1 text-slate-500">A human reads every support ticket. You can also try a <Link href="/free-ats-checker" className="text-[#1D4ED8] underline">free ATS check</Link> first.</p>
            </div>
            <Link href="/contact" className="rounded-lg bg-[#1D4ED8] px-4 py-2.5 font-semibold text-white">Contact support</Link>
          </CardContent>
        </Card>
      </div>
    </MarketingShell>
  );
}
