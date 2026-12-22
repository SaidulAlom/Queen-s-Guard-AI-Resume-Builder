import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { MarketingShell } from '@/components/public/marketing-shell';
import { ResumePreview } from '@/components/resume/resume-preview';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Alert } from '@/components/ui/alert';
import { FICTIONAL_EXAMPLES, getExampleBySlug } from '@/lib/content/examples';
import { EXAMPLE_INDUSTRY_ADVICE } from '@/lib/content/example-advice';
import { createDefaultDesign, getTemplateBySlug } from '@/features/templates/catalog';
import { jsonLdString, publicMetadata, canonicalBaseUrl } from '@/lib/seo';

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: { params: Promise<{ profession: string }> }): Promise<Metadata> {
  const { profession } = await params;
  const ex = getExampleBySlug(profession);
  if (!ex) return { title: 'Resume example not found' };
  return publicMetadata({
    title: `${ex.professionLabel} Resume Example (Fictional Sample for India)`,
    description: `${ex.professionLabel} resume example for ${ex.targetRole} — clearly fictional sample showing honest layout, bullet structure and keyword placement.`,
    path: `/resume-examples/${ex.slug}`,
  });
}

export default async function ResumeExampleDetailPage({ params }: { params: Promise<{ profession: string }> }) {
  const { profession } = await params;
  const ex = getExampleBySlug(profession);
  if (!ex) notFound();
  const tpl = getTemplateBySlug(ex.templateSlug) ?? getTemplateBySlug('ats-classic')!;
  const advice = EXAMPLE_INDUSTRY_ADVICE[ex.slug];
  const design = createDefaultDesign(tpl.slug);

  // Article structured data about the article page — explicitly NOT Review/AggregateRating.
  const articleLd = {
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline: `${ex.professionLabel} Resume Example (Fictional Sample)`,
    about: ex.targetRole,
    isAccessibleForFree: true,
    author: { '@type': 'Organization', name: 'QueensGuard Editorial' },
    mainEntityOfPage: `${canonicalBaseUrl()}/resume-examples/${ex.slug}`,
    abstract: 'Fictional demonstration persona showing resume structure for Indian applicants. Not a real person or testimonial.',
  };

  return (
    <MarketingShell>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdString(articleLd) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdString({
        '@context': 'https://schema.org',
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Home', item: `${canonicalBaseUrl()}/` },
          { '@type': 'ListItem', position: 2, name: 'Resume examples', item: `${canonicalBaseUrl()}/resume-examples` },
          { '@type': 'ListItem', position: 3, name: ex.professionLabel, item: `${canonicalBaseUrl()}/resume-examples/${ex.slug}` },
        ],
      }) }} />
      <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
        <nav aria-label="Breadcrumb" className="mb-6 text-xs text-slate-500">
          <Link href="/" className="underline">Home</Link> / <Link href="/resume-examples" className="underline">Resume examples</Link> / <span className="text-slate-700 dark:text-slate-300">{ex.professionLabel}</span>
        </nav>

        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="warning">Fictional sample — not a real candidate</Badge>
          <Badge variant="neutral">Suggested template: {tpl.name}</Badge>
        </div>
        <h1 className="mt-3 text-3xl font-extrabold tracking-tight sm:text-4xl">{ex.professionLabel} Resume Example</h1>
        <p className="mt-3 max-w-3xl text-sm text-slate-600 dark:text-slate-300">{ex.intro}</p>

        <div className="mt-8 grid gap-8 lg:grid-cols-[1fr_360px] lg:items-start">
          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-slate-100 p-4 dark:border-slate-700 dark:bg-slate-800">
            <div className="mx-auto w-fit shadow-lg ring-1 ring-slate-200">
              <ResumePreview content={ex.content} design={design} template={tpl} paper="A4" zoom={0.78} />
            </div>
          </div>

          <div className="space-y-5">
            <Alert variant="info" title="Use the pattern, not the facts">
              “{ex.content.personal.fullName}” is fictional and works for {ex.targetRole}. Replace every line below with YOUR true jobs, dates, skills and numbers.
            </Alert>
            <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
              <h2 className="text-base font-bold">Why this structure works</h2>
              <ul className="mt-2 list-disc space-y-2 pl-5 text-sm text-slate-600 dark:text-slate-300">
                {ex.learningPoints.map((p) => <li key={p}>{p}</li>)}
              </ul>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-5 text-sm dark:border-slate-800 dark:bg-slate-900">
              <h2 className="font-bold">Skills used in this fictional sample</h2>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {(ex.content.technicalSkills ?? []).map((s) => (
                  <span key={s} className="rounded bg-slate-100 px-2 py-1 text-xs dark:bg-slate-800">{s}</span>
                ))}
              </div>
            </div>
            <div className="flex flex-col gap-3">
              <Button asChild className="min-h-12"><Link href={`/app/new?flow=${ex.flow}&template=${encodeURIComponent(tpl.slug)}`}>Start a blank resume in this flow</Link></Button>
              <Button asChild variant="outline" className="min-h-11"><Link href="/guides/fresher-resume-india">Read how to write your own bullets</Link></Button>
            </div>
          </div>
        </div>

        {advice ? (
          <div className="mt-12 grid gap-5 md:grid-cols-2">
            <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
              <h2 className="text-lg font-bold">Advice specific to {ex.professionLabel}</h2>
              <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">{advice.context}</p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
              <h2 className="text-lg font-bold">Interview &amp; screening tip</h2>
              <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">{advice.hiringTip}</p>
              <p className="mt-3 text-xs text-slate-500">Matching template: <Link href={`/templates/${encodeURIComponent(tpl.slug)}`} className="font-semibold text-[#1D4ED8] underline">{tpl.name}</Link> · <Link href="/guides" className="font-semibold text-[#1D4ED8] underline">More guides</Link></p>
            </div>
          </div>
        ) : null}

        <div className="mt-12 border-t pt-6 text-xs text-slate-500">
          More examples:{' '}
          {FICTIONAL_EXAMPLES.filter((e) => e.slug !== ex.slug).slice(0, 4).map((o, i) => (
            <span key={o.slug}>{i > 0 ? ' · ' : ''}<Link href={`/resume-examples/${o.slug}`} className="text-[#1D4ED8] underline">{o.professionLabel}</Link></span>
          ))}
        </div>
      </div>
    </MarketingShell>
  );
}
