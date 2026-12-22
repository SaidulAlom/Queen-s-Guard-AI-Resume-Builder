'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { ResumePreview } from '@/components/resume/resume-preview';
import { createDefaultDesign, getTemplateBySlug } from '@/features/templates/catalog';
import type { ResumeContent } from '@/features/resume/schema';

export interface GalleryTemplate {
  slug: string;
  name: string;
  class: 'ATS' | 'Visual';
  tier: 'free' | 'pro';
  tagline: string;
  description: string;
  best_for: string[];
  is_mvp: boolean;
  active: boolean;
}

export function TemplateGallery({ templates, sampleContent, showInactiveSection = true }: { templates: GalleryTemplate[]; sampleContent: ResumeContent; showInactiveSection?: boolean }) {
  const [cls, setCls] = useState<'all' | 'ATS' | 'Visual'>('all');
  const [tier, setTier] = useState<'all' | 'free' | 'pro'>('all');
  const [roleQ, setRoleQ] = useState('');

  const activeList = templates.filter((t) => t.active);
  const inactiveList = templates.filter((t) => !t.active);

  const q = roleQ.trim().toLowerCase();
  const filteredActive = activeList.filter((t) =>
    (cls === 'all' || t.class === cls) &&
    (tier === 'all' || t.tier === tier) &&
    (!q || t.name.toLowerCase().includes(q) || t.tagline.toLowerCase().includes(q) || t.description.toLowerCase().includes(q) || (t.best_for ?? []).join(' ').toLowerCase().includes(q)),
  );

  function renderGrid(list: GalleryTemplate[]) {
    return (
      <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
        {list.map((t) => {
          const def = getTemplateBySlug(t.slug) ?? getTemplateBySlug('ats-classic')!;
          const design = createDefaultDesign(def.slug);
          return (
            <Card key={t.slug} className="flex flex-col overflow-hidden" data-testid={`template-card-${t.slug}`}>
              <div className="relative h-56 overflow-hidden bg-slate-100 p-3 dark:bg-slate-800">
                <div className="mx-auto w-fit shadow-md ring-1 ring-slate-200">
                  <ResumePreview content={sampleContent} design={design} template={def} paper="A4" thumbnail zoom={0.31} />
                </div>
              </div>
              <CardContent className="flex flex-1 flex-col space-y-3">
                <div className="flex flex-wrap items-center gap-1.5">
                  <Badge variant={t.tier === 'pro' ? 'pro' : 'free'}>{t.tier === 'pro' ? 'Pro' : 'Free'}</Badge>
                  <Badge variant={t.class === 'ATS' ? 'default' : 'warning'}>{t.class === 'ATS' ? 'ATS · single-column' : 'Visual · styled'}</Badge>
                  {!t.active ? <Badge variant="neutral">Not enabled for MVP</Badge> : null}
                </div>
                <div>
                  <h3 className="font-semibold text-slate-900 dark:text-white">{t.name}</h3>
                  <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">{t.tagline || t.description}</p>
                </div>
                {t.best_for?.length ? (
                  <p className="text-[11px] text-slate-500"><strong>Good for:</strong> {t.best_for.slice(0, 4).join(', ')}</p>
                ) : null}
                <p className="text-xs text-slate-500">
                  {t.tier === 'pro' ? 'Pro layout — styled PDF needs premium entitlement; free basic PDF fallback is always available.' : 'Free layout — PDF download free on this layout.'}
                </p>
                <div className="mt-auto flex flex-wrap gap-2 pt-1">
                  <Button asChild size="sm" className="min-h-11"><Link href={t.active ? `/app/new?template=${encodeURIComponent(t.slug)}` : `/templates/${encodeURIComponent(t.slug)}`}>{t.active ? 'Use template' : 'See details'}</Link></Button>
                  <Button asChild size="sm" variant="outline" className="min-h-11"><Link href={`/templates/${encodeURIComponent(t.slug)}`}>Details</Link></Button>
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Filter by template class">
          {(['all', 'ATS', 'Visual'] as const).map((c) => (
            <button key={c} type="button" onClick={() => setCls(c)} className={`rounded-lg px-3 py-2 text-sm font-medium ${cls === c ? 'bg-[#1D4ED8] text-white' : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200'}`} aria-pressed={cls === c}>
              {c === 'all' ? 'All classes' : c === 'ATS' ? 'ATS-friendly' : 'Visual (styled)'}
            </button>
          ))}
          <span className="mx-2 hidden h-6 w-px bg-slate-200 sm:inline-block" />
          {(['all', 'free', 'pro'] as const).map((tr) => (
            <button key={tr} type="button" onClick={() => setTier(tr)} className={`rounded-lg px-3 py-2 text-sm font-medium ${tier === tr ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900' : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200'}`} aria-pressed={tier === tr}>
              {tr === 'all' ? 'Free & Pro' : tr === 'free' ? 'Free only' : 'Pro only'}
            </button>
          ))}
        </div>
        <div>
          <Label className="sr-only">Filter by role or keyword</Label>
          <Input value={roleQ} onChange={(e) => setRoleQ(e.target.value)} placeholder="Filter by role or keyword (e.g. fresher, software, executive…)" aria-label="Filter templates by role or keyword" />
        </div>
      </div>

      <div>
        <h2 className="mb-4 text-xl font-bold">MVP lineup — {filteredActive.length} template{filteredActive.length === 1 ? '' : 's'} active now</h2>
        {filteredActive.length ? renderGrid(filteredActive) : <p className="rounded-lg bg-white p-6 text-sm text-slate-600 dark:bg-slate-900 dark:text-slate-300">No active templates match those filters — clear the search box to see all 6.</p>}
      </div>

      {showInactiveSection && inactiveList.length > 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <h2 className="text-base font-semibold">Additional {inactiveList.length} catalogue designs — inactive by default for MVP</h2>
            <Badge variant="neutral">Post-MVP catalogue (PRD §32)</Badge>
          </div>
          <p className="mb-3 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
            PRD Section 32 places “9 more templates” in the post-launch Days 31–90 phase, while our renderer can draw all 15 catalogue definitions. At launch, the 6 MVP layouts above are active in the database (is_mvp=true) and the 9 extra designs below are stored inactive so launch scope stays honest. You can still preview what they are on their detail pages below — the operator can enable them in Admin if desired.
          </p>
          <ul className="flex flex-wrap gap-2 text-xs">
            {inactiveList.map((t) => (
              <li key={t.slug}>
                <Link href={`/templates/${encodeURIComponent(t.slug)}`} className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1.5 hover:border-[#1D4ED8] dark:border-slate-700">
                  {t.name} ({t.tier === 'pro' ? 'Pro' : 'Free'}) →
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
