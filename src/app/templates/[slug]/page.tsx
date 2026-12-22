import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { MarketingShell } from '@/components/public/marketing-shell';
import { ResumePreview } from '@/components/resume/resume-preview';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import { getTemplatesFromDb } from '@/lib/settings';
import { createDefaultDesign, getTemplateBySlug } from '@/features/templates/catalog';
import { FICTIONAL_EXAMPLES } from '@/lib/content/examples';
import { canonicalBaseUrl, jsonLdString, publicMetadata } from '@/lib/seo';

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const dbRows = await getTemplatesFromDb(true);
  const row = dbRows.find((r) => r.slug === slug);
  const def = getTemplateBySlug(slug);
  if (!row && !def) return { title: 'Template not found', robots: { index: false, follow: true } };
  const isActive = row ? Boolean(row.active) : false;
  const name = row?.name || def!.name;
  const desc = row?.tagline || row?.description || def?.tagline || '';
  return publicMetadata({
    title: isActive
      ? `${name} Resume Template — Preview & Free Basic PDF`
      : `${name} Resume Template Preview (Post-MVP Catalogue — Inactive)`,
    description: desc || `${name} resume template preview for Indian job seekers.`,
    path: `/templates/${encodeURIComponent(slug)}`,
    noIndex: !isActive,
  });
}

export default async function TemplateDetailPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const dbRows = await getTemplatesFromDb(true);
  const row = dbRows.find((r) => r.slug === slug);
  const def = getTemplateBySlug(slug);
  if (!row && !def) notFound();

  const name = row?.name || def!.name;
  const tier = (row?.tier || def!.tier) as 'free' | 'pro';
  const tClass = (row?.class || def!.class) as 'ATS' | 'Visual';
  const isActive = row ? Boolean(row.active) : false;
  const sample = FICTIONAL_EXAMPLES.find((e) => (tier === 'free' ? e.flow === 'fresher' : e.flow === 'experienced') && e.templateSlug === slug)
    ?? FICTIONAL_EXAMPLES.find((e) => e.flow === (tClass === 'ATS' ? 'fresher' : 'experienced'))
    ?? FICTIONAL_EXAMPLES[0]!;
  const design = createDefaultDesign(isActive ? slug : 'ats-classic');
  const resumeFlow = tClass === 'ATS' ? 'fresher' : 'experienced';
  const bestFor = Array.isArray(row?.best_for) ? (row!.best_for as string[]) : [];

  const crumbLd = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: `${canonicalBaseUrl()}/` },
      { '@type': 'ListItem', position: 2, name: 'Templates', item: `${canonicalBaseUrl()}/templates` },
      { '@type': 'ListItem', position: 3, name, item: `${canonicalBaseUrl()}/templates/${encodeURIComponent(slug)}` },
    ],
  };

  return (
    <MarketingShell>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdString(crumbLd) }} />
      <nav aria-label="Breadcrumb" className="mx-auto max-w-6xl px-4 pt-6 text-xs text-slate-500 sm:px-6">
        <Link href="/" className="underline">Home</Link> / <Link href="/templates" className="underline">Templates</Link> / <span className="text-slate-700 dark:text-slate-300">{name}</span>
      </nav>
      <section className="py-8">
        <div className="mx-auto grid max-w-6xl gap-10 px-4 sm:px-6 lg:grid-cols-2 lg:items-start">
          <div className="overflow-hidden rounded-xl border border-slate-200 bg-slate-100 p-3 dark:border-slate-700 dark:bg-slate-800">
            <div className="mx-auto w-fit shadow-md ring-1 ring-slate-200">
              <ResumePreview
                content={sample.content}
                design={isActive ? createDefaultDesign(slug) : design}
                template={def ?? getTemplateBySlug('ats-classic')!}
                paper="A4"
                zoom={0.62}
              />
            </div>
            <p className="mt-3 text-center text-[11px] text-slate-500">Visual preview rendered with a fictional sample persona — not a real customer.</p>
          </div>

          <div className="space-y-5">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant={tier === 'pro' ? 'pro' : 'free'}>{tier === 'pro' ? 'Pro tier' : 'Free tier'}</Badge>
              <Badge variant="neutral">{tClass} layout</Badge>
              {isActive ? <Badge variant="default">Active in MVP lineup</Badge> : <Badge variant="warning">Post-MVP catalogue — inactive for export</Badge>}
            </div>
            <h1 className="text-3xl font-extrabold tracking-tight sm:text-4xl">{name}</h1>
            <p className="text-base leading-relaxed text-slate-600 dark:text-slate-300">{row?.description || def?.tagline || name}</p>
            {bestFor.length ? (
              <Card>
                <CardContent className="p-4 text-sm">
                  <h2 className="font-semibold">Best suited for</h2>
                  <ul className="mt-2 list-disc space-y-1 pl-5 text-slate-600 dark:text-slate-300">
                    {bestFor.map((b) => <li key={b}>{b}</li>)}
                  </ul>
                </CardContent>
              </Card>
            ) : null}

            <div className="rounded-xl bg-blue-50 p-4 text-sm text-blue-950 dark:bg-blue-950/30 dark:text-blue-100">
              <p className="font-semibold">Template availability &amp; download rules</p>
              <ul className="mt-2 list-disc space-y-1 pl-5 text-xs leading-relaxed">
                <li>Active in our MVP lineup right now: <strong>{isActive ? 'Yes' : 'No'}</strong>.</li>
                {isActive ? (
                  <>
                    <li><strong>Free basic PDF:</strong> available on any active resume in our clean single-column basic layout (uses no paid entitlement).</li>
                    {tier === 'pro' ? (
                      <li><strong>This Pro styled PDF / DOCX:</strong> needs a paid unlock covering this resume (Premium Resume Download or active Pro access) or an account DOCX/PDF entitlement — never promised on the free tier.</li>
                    ) : (
                      <li><strong>This free template PDF:</strong> available for everyone with the accuracy attestation ticked.</li>
                    )}
                  </>
                ) : (
                  <li><strong>Not enabled for new resumes or exports:</strong> this is one of the 9 post-MVP catalogue designs (PRD Section 32 places 9 additional designs after launch). Our editor falls back to an active MVP layout and our export API rejects inactive template slugs for styled export. It is shown here for visual preview only and is not included or promised in any plan&apos;s price.</li>
                )}
              </ul>
            </div>

            <div className="flex flex-wrap gap-3">
              {isActive ? (
                <Button asChild size="lg" className="min-h-12">
                  <Link href={`/app/new?template=${encodeURIComponent(slug)}&flow=${resumeFlow}`}>Use this active layout</Link>
                </Button>
              ) : (
                <Button asChild size="lg" className="min-h-12">
                  <Link href={`/app/new?template=ats-classic&flow=${resumeFlow}`}>Start with an active MVP template</Link>
                </Button>
              )}
              {isActive && slug !== 'ats-classic' ? (
                <Button asChild size="lg" variant="outline" className="min-h-12">
                  <Link href="/templates/ats-classic">Compare ATS Classic (free)</Link>
                </Button>
              ) : null}
            </div>

            <p className="text-xs text-slate-500">See all <Link href="/templates" className="text-[#1D4ED8] underline">active resume templates</Link> or read our <Link href="/guides/fresher-resume-india" className="text-[#1D4ED8] underline">fresher resume guide</Link>.</p>
          </div>
        </div>
      </section>
    </MarketingShell>
  );
}
