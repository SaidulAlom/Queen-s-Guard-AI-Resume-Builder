import Link from 'next/link';
import { getCurrentUser } from '@/lib/auth';
import { getTemplatesFromDb } from '@/lib/settings';
import { ResumeEditor } from '@/components/builder/resume-editor';
import { TemplateOnboarding } from '@/components/builder/template-onboarding';
import type { ResumeFlow } from '@/features/resume/schema';
import { getTemplateBySlug } from '@/features/templates/catalog';
import { FICTIONAL_EXAMPLES } from '@/lib/content/examples';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'New resume' };

export default async function NewResumePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const [templates, user] = await Promise.all([getTemplatesFromDb(false), getCurrentUser()]);
  const rawFlow = typeof sp.flow === 'string' ? sp.flow : 'general';
  const flow: ResumeFlow = rawFlow === 'fresher' || rawFlow === 'experienced' || rawFlow === 'career_switch' || rawFlow === 'general' ? rawFlow : 'general';
  const hasExplicitTemplate = typeof sp.template === 'string' && sp.template.trim().length > 0;
  const rawSlug = hasExplicitTemplate ? (sp.template as string) : 'ats-classic';
  const activeSlug = templates.some((t) => t.slug === rawSlug) ? rawSlug : (templates[0]?.slug || 'ats-classic');
  const tplDef = getTemplateBySlug(activeSlug);

  const initialTabRaw = typeof sp.tab === 'string' ? sp.tab : 'content';
  const initialTab = initialTabRaw === 'design' || initialTabRaw === 'analyze' || initialTabRaw === 'tailor' || initialTabRaw === 'export' ? initialTabRaw : 'content';
  const initialModeRaw = typeof sp.mode === 'string' ? sp.mode : 'form';
  const initialContentMode = initialModeRaw === 'wizard' || initialModeRaw === 'chat' ? initialModeRaw : 'form';

  const mappedTemplates = templates.map((t) => ({
    slug: t.slug,
    name: t.name,
    class: t.class,
    tier: t.tier,
    active: t.active,
    tagline: t.tagline,
  }));

  return (
    <div className="space-y-4">
      {!hasExplicitTemplate ? (
        <TemplateOnboarding
          templates={mappedTemplates}
          sampleContent={FICTIONAL_EXAMPLES[0]!.content}
          initialFlow={flow}
          initialTemplateSlug={activeSlug}
        />
      ) : (
        <div className="rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Pick your starting flow &amp; template — or type right away below</p>
            <Link href="/app/new" className="text-xs font-semibold text-[#1D4ED8] hover:underline">
              Visual template picker
            </Link>
          </div>
          <div className="mt-2 flex flex-wrap gap-2 text-xs">
            {(['fresher', 'experienced', 'career_switch', 'general'] as const).map((f) => (
              <Link key={f} href={`/app/new?flow=${f}&template=${activeSlug}&mode=${initialContentMode}`} className={`rounded-md px-2.5 py-2 font-medium ${flow === f ? 'bg-[#1D4ED8] text-white' : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200'}`}>
                {f === 'fresher' ? 'Fresher (projects first)' : f === 'experienced' ? 'Experienced' : f === 'career_switch' ? 'Career switch' : 'General'}
              </Link>
            ))}
          </div>
          <div className="mt-2 flex flex-wrap gap-1.5 text-xs">
            {templates.map((t) => (
              <Link key={t.slug} href={`/app/new?flow=${flow}&template=${t.slug}&mode=${initialContentMode}`} className={`rounded-md border px-2 py-1.5 ${t.slug === activeSlug ? 'border-[#1D4ED8] font-semibold text-[#1D4ED8]' : 'border-slate-200 text-slate-600 dark:border-slate-700 dark:text-slate-300'}`}>
                {t.name} ({t.tier === 'pro' ? 'Pro' : 'Free'})
              </Link>
            ))}
          </div>
          <p className="mt-2 text-xs text-slate-500">
            Template selected: <strong>{tplDef?.name || activeSlug}</strong>. Free PDF downloads always work on ATS Classic, Minimalist and Fresher; Pro styled PDF/DOCX requires entitlement, and every layout lets you fall back to a free basic PDF.
          </p>
        </div>
      )}
      <ResumeEditor
        initialResume={null}
        templates={mappedTemplates}
        initialFlow={flow}
        initialTemplateSlug={activeSlug}
        initialTab={initialTab}
        initialContentMode={initialContentMode}
        tailoringEntitled={false}
      />
      {!user ? <p className="text-xs text-slate-500">Saving to the cloud creates an anonymous guest session automatically (starts with 5 guest light credits, which top up once by +10 to reach 15 after you add an email in Settings — never 20).</p> : null}
    </div>
  );
}
