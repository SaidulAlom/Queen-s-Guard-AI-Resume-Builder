'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, Check, FileUp, ListOrdered } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { ResumePreview } from '@/components/resume/resume-preview';
import { createDefaultDesign, getTemplateBySlug } from '@/features/templates/catalog';
import type { ResumeContent, ResumeFlow } from '@/features/resume/schema';

export interface OnboardingTemplate {
  slug: string;
  name: string;
  class: 'ATS' | 'Visual';
  tier: 'free' | 'pro';
  active: boolean;
  tagline: string;
}

const FLOW_OPTIONS: Array<{ id: ResumeFlow; label: string; hint: string }> = [
  { id: 'fresher', label: 'Fresher / Student', hint: 'Projects first' },
  { id: 'experienced', label: 'Experienced', hint: 'Work history first' },
  { id: 'career_switch', label: 'Career switch', hint: 'Skills & summary focus' },
  { id: 'general', label: 'General', hint: 'Balanced layout' },
];

export function TemplateOnboarding({
  templates,
  sampleContent,
  initialFlow = 'general',
  initialTemplateSlug,
}: {
  templates: OnboardingTemplate[];
  sampleContent: ResumeContent;
  initialFlow?: ResumeFlow;
  initialTemplateSlug?: string;
}) {
  const [flow, setFlow] = useState<ResumeFlow>(initialFlow);
  const [tierFilter, setTierFilter] = useState<'all' | 'free' | 'pro'>('all');
  const [selectedSlug, setSelectedSlug] = useState<string>(
    initialTemplateSlug && templates.some((t) => t.slug === initialTemplateSlug)
      ? initialTemplateSlug
      : (templates[0]?.slug ?? 'ats-classic'),
  );

  const visibleTemplates = useMemo(() => {
    if (tierFilter === 'all') return templates;
    return templates.filter((t) => t.tier === tierFilter);
  }, [templates, tierFilter]);

  const selectedTemplate = templates.find((t) => t.slug === selectedSlug) ?? templates[0];

  return (
    <section
      aria-label="Choose a resume template to start"
      className="space-y-5 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6 dark:border-slate-800 dark:bg-slate-900"
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <Badge variant="default" className="mb-2">Step 0 · Quick setup</Badge>
          <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl dark:text-white">
            Pick a template &amp; start building
          </h1>
          <p className="mt-1 max-w-2xl text-sm text-slate-600 dark:text-slate-300">
            Start with our step-by-step wizard (with clickable starter phrases) or upload an existing PDF/DOCX resume. No card or sign-up required to type.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button asChild size="lg" className="min-h-12">
            <Link href={`/app/new?flow=${flow}&template=${encodeURIComponent(selectedSlug)}&mode=wizard`}>
              <ListOrdered className="h-4 w-4" />
              Create new (step-by-step)
              <ArrowRight className="h-4 w-4" />
            </Link>
          </Button>
          <Button asChild size="lg" variant="outline" className="min-h-12">
            <Link href="/app?import=1">
              <FileUp className="h-4 w-4" />
              Upload existing
            </Link>
          </Button>
        </div>
      </div>

      {/* Flow & tier filter bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4 dark:border-slate-800">
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Experience level">
          <span className="mr-1 text-xs font-semibold text-slate-500">Experience:</span>
          {FLOW_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              aria-pressed={flow === opt.id}
              onClick={() => setFlow(opt.id)}
              className={`min-h-10 rounded-full border px-3 text-xs font-medium transition-colors ${
                flow === opt.id
                  ? 'border-[#1D4ED8] bg-[#1D4ED8] text-white'
                  : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-slate-300 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800" role="group" aria-label="Filter templates by plan">
          {(['all', 'free', 'pro'] as const).map((tier) => (
            <button
              key={tier}
              type="button"
              aria-pressed={tierFilter === tier}
              onClick={() => setTierFilter(tier)}
              className={`min-h-9 rounded-md px-3 text-xs font-semibold capitalize transition-colors ${
                tierFilter === tier
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-950 dark:text-white'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              {tier}
            </button>
          ))}
        </div>
      </div>

      {/* Live mini-resume template cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {visibleTemplates.map((t) => {
          const def = getTemplateBySlug(t.slug);
          const design = createDefaultDesign(t.slug);
          const selected = t.slug === selectedSlug;
          return (
            <button
              key={t.slug}
              type="button"
              onClick={() => setSelectedSlug(t.slug)}
              aria-pressed={selected}
              className={`group flex flex-col overflow-hidden rounded-xl border-2 text-left transition-all ${
                selected
                  ? 'border-[#1D4ED8] ring-2 ring-blue-100 dark:ring-blue-950'
                  : 'border-slate-200 hover:border-slate-300 dark:border-slate-700 dark:hover:border-slate-600'
              }`}
            >
              <div className="relative flex h-[230px] items-start justify-center overflow-hidden bg-slate-100 p-3 dark:bg-slate-800">
                {def ? (
                  <ResumePreview
                    content={sampleContent}
                    design={design}
                    template={def}
                    paper="A4"
                    thumbnail
                    zoom={0.26}
                  />
                ) : null}
                {selected ? (
                  <span className="absolute right-2.5 top-2.5 inline-flex h-7 w-7 items-center justify-center rounded-full bg-[#1D4ED8] text-white shadow">
                    <Check className="h-4 w-4" />
                  </span>
                ) : null}
              </div>

              <div className="flex flex-1 flex-col gap-1.5 bg-white p-3 dark:bg-slate-900">
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <span className="text-sm font-bold text-slate-900 dark:text-white">{t.name}</span>
                  <div className="flex gap-1">
                    <Badge variant={t.tier === 'pro' ? 'pro' : 'free'}>
                      {t.tier === 'pro' ? 'Pro' : 'Free'}
                    </Badge>
                    <Badge variant="neutral">{t.class}</Badge>
                  </div>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300">{t.tagline}</p>
              </div>
            </button>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-300">
        <span>
          Selected: <strong className="text-slate-900 dark:text-white">{selectedTemplate?.name ?? selectedSlug}</strong>
          {' · '}Free PDF works on Free templates (and Pro templates can always fall back to a free basic PDF).
        </span>
        <a href="#editor-workspace" className="font-semibold text-[#1D4ED8] underline">
          Skip to full editor below ↓
        </a>
      </div>
    </section>
  );
}
