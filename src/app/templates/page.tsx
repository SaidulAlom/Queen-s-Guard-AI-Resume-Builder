import type { Metadata } from 'next';
import { MarketingShell } from '@/components/public/marketing-shell';
import { TemplateGallery } from '@/components/public/template-gallery';
import { getTemplatesFromDb } from '@/lib/settings';
import { FICTIONAL_EXAMPLES } from '@/lib/content/examples';
import { publicMetadata } from '@/lib/seo';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = publicMetadata({
  title: 'Resume Templates for India — Free ATS & Pro Styled Layouts',
  description: 'Clean single-column ATS templates and polished visual layouts for Indian job seekers. Filter by ATS, Visual, Free or Pro — all with free basic PDF fallback.',
  path: '/templates',
});

export default async function TemplatesPage() {
  const rows = await getTemplatesFromDb(true);
  const sample = FICTIONAL_EXAMPLES[0]!.content;
  const gallery = rows.map((t) => ({
    slug: t.slug,
    name: t.name,
    class: t.class as 'ATS' | 'Visual',
    tier: t.tier as 'free' | 'pro',
    tagline: t.tagline || '',
    description: t.description || '',
    best_for: Array.isArray(t.best_for) ? (t.best_for as string[]) : [],
    is_mvp: Boolean(t.is_mvp),
    active: Boolean(t.active),
  }));

  return (
    <MarketingShell>
      <section className="border-b border-slate-200 bg-white py-12 dark:border-slate-800 dark:bg-slate-900">
        <div className="mx-auto max-w-7xl px-4 sm:px-6">
          <h1 className="text-3xl font-extrabold tracking-tight sm:text-4xl">Resume templates for India</h1>
          <p className="mt-3 max-w-3xl text-base text-slate-600 dark:text-slate-300">
            Every template renders real selectable text — not image screenshots — on A4 or US Letter paper. Filter by layout class (ATS vs Visual), price tier, or role keyword. Free PDF downloads use the clean basic single-column layout on any template.
          </p>
        </div>
      </section>
      <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
        <TemplateGallery templates={gallery} sampleContent={sample} />
      </div>
    </MarketingShell>
  );
}
