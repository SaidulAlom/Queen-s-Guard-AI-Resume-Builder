'use client';

import Link from 'next/link';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import type { ResumeDesign } from '@/features/resume/schema';
import { createDefaultDesign, getTemplateBySlug } from '@/features/templates/catalog';
import { orderForTemplate } from '@/features/templates/catalog';

export interface ActiveTemplateInfo {
  slug: string;
  name: string;
  class: 'ATS' | 'Visual';
  tier: 'free' | 'pro';
  active: boolean;
  tagline?: string;
}

const COLOR_PRESETS = [
  { label: 'Ink black', hex: '#111827' },
  { label: 'Primary blue', hex: '#1D4ED8' },
  { label: 'Forest teal', hex: '#0F766E' },
  { label: 'Deep amber brown', hex: '#7C2D12' },
  { label: 'Indigo violet', hex: '#4C1D95' },
  { label: 'Crimson plum', hex: '#9F1239' },
];

function relLum(hex: string): number {
  const m = hex.replace('#', '');
  const r = parseInt(m.slice(0, 2), 16) / 255;
  const g = parseInt(m.slice(2, 4), 16) / 255;
  const b = parseInt(m.slice(4, 6), 16) / 255;
  const lin = (c: number) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

function contrastOnWhite(hex: string): number {
  const l = relLum(hex);
  return (1.05) / (l + 0.05);
}

export function DesignPanel({
  design,
  onChange,
  templates,
  onSwitchTemplate,
}: {
  design: ResumeDesign;
  onChange: (next: ResumeDesign) => void;
  templates: ActiveTemplateInfo[];
  onSwitchTemplate?: (slug: string) => void;
}) {
  const ratio = contrastOnWhite(design.accentColor);
  const activeTemplates = templates.filter((t) => t.active);

  return (
    <div className="space-y-6">
      <div>
        <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Template</h3>
        <p className="mt-1 text-xs text-slate-500">Resume content is one JSON document separate from design — switching templates never loses your text.</p>
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          {activeTemplates.map((t) => {
            const selected = design.templateSlug === t.slug;
            return (
              <button
                key={t.slug}
                type="button"
                onClick={() => {
                  onSwitchTemplate?.(t.slug);
                  const base = createDefaultDesign(t.slug);
                  onChange({ ...design, templateSlug: t.slug, fontFamily: base.fontFamily, accentColor: base.accentColor });
                }}
                className={`rounded-lg border-2 p-3 text-left transition ${selected ? 'border-[#1D4ED8] bg-blue-50 dark:bg-blue-950/30' : 'border-slate-200 bg-white hover:border-slate-300 dark:border-slate-700 dark:bg-slate-900'}`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-slate-900 dark:text-white">{t.name}</span>
                  <Badge variant={t.tier === 'pro' ? 'pro' : 'free'}>{t.tier === 'pro' ? 'Pro' : 'Free'}</Badge>
                </div>
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">{t.tagline || (t.class === 'Visual' ? 'Designed for human readers (Visual)' : 'Single-column ATS layout')}</p>
                <p className="mt-1 text-[11px] text-slate-500">{t.class === 'Visual' ? 'Visual — designed for human readers' : 'ATS single-column style'}</p>
              </button>
            );
          })}
        </div>
        {activeTemplates.find((t) => t.slug === design.templateSlug)?.tier === 'pro' ? (
          <p className="mt-2 rounded-md bg-blue-50 p-2.5 text-xs text-blue-950 dark:bg-blue-950/40 dark:text-blue-100">
            You’re previewing a Pro template — enjoy editing in it! At download, free PDF on a free basic layout is always available, and Pro styling unlocks with a paid plan (see the Export tab for DB prices). <Link href="/pricing" className="font-semibold underline">View pricing</Link>
          </p>
        ) : null}
        <p className="mt-2 text-xs text-slate-500">No template can be guaranteed to parse in every system.</p>
      </div>

      <div>
        <p className="text-sm font-semibold text-slate-900 dark:text-white">Font family (tested embedded fonts)</p>
        <div className="mt-2 flex flex-wrap gap-2">
          {(['sans', 'serif'] as const).map((ff) => (
            <Button key={ff} type="button" variant={design.fontFamily === ff ? 'default' : 'outline'} className="min-h-11 h-auto whitespace-normal py-2 text-center" onClick={() => onChange({ ...design, fontFamily: ff })}>
              {ff === 'sans' ? 'Sans-serif (clean & modern)' : 'Serif (classic & editorial)'}
            </Button>
          ))}
        </div>
      </div>

      <div>
        <p className="text-sm font-semibold text-slate-900 dark:text-white">Accent colour</p>
        <div className="mt-2 flex flex-wrap gap-2">
          {COLOR_PRESETS.map((c) => (
            <button
              key={c.hex}
              type="button"
              aria-label={`Use accent colour ${c.label}`}
              onClick={() => onChange({ ...design, accentColor: c.hex })}
              className={`flex h-11 items-center gap-2 rounded-lg border-2 px-3 text-xs font-medium ${design.accentColor.toLowerCase() === c.hex.toLowerCase() ? 'border-[#1D4ED8] bg-blue-50 dark:bg-blue-950/40' : 'border-slate-200 dark:border-slate-700'}`}
            >
              <span className="h-5 w-5 rounded-full" style={{ backgroundColor: c.hex }} aria-hidden="true" /> {c.label}
            </button>
          ))}
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <label htmlFor="custom-accent-color" className="text-xs font-medium text-slate-700 dark:text-slate-200">Custom colour</label>
          <input id="custom-accent-color" type="color" value={design.accentColor} onChange={(e) => onChange({ ...design, accentColor: e.target.value.toUpperCase() })} className="h-11 w-16 cursor-pointer rounded border border-slate-300 bg-white p-1 dark:border-slate-600" />
          <span className={`text-xs font-medium ${ratio >= 4.5 ? 'text-[#15803D]' : 'text-[#B45309]'}`}>
            Contrast on white: {ratio.toFixed(2)}:1 {ratio >= 4.5 ? '(passes WCAG AA text contrast)' : '(below 4.5:1 — pick a darker shade for readability)'}
          </span>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <Label htmlFor="design-font-size">Body font size: {design.fontSize} pt</Label>
          <input id="design-font-size" type="range" min={9} max={12} step={0.5} value={design.fontSize} onChange={(e) => onChange({ ...design, fontSize: Number(e.target.value) })} className="mt-2 h-11 w-full accent-blue-700" />
          <p className="text-xs text-slate-500">Tested range: 9–12 pt</p>
        </div>
        <div>
          <Label htmlFor="design-margin">Page margins: {design.marginMm} mm</Label>
          <input id="design-margin" type="range" min={12} max={25} step={1} value={design.marginMm} onChange={(e) => onChange({ ...design, marginMm: Number(e.target.value) })} className="mt-2 h-11 w-full accent-blue-700" />
          <p className="text-xs text-slate-500">Range: 12–25 mm</p>
        </div>
      </div>

      <div>
        <p className="text-sm font-semibold text-slate-900 dark:text-white">Spacing preset</p>
        <div className="mt-2 flex flex-wrap gap-2">
          {(['compact', 'comfortable', 'relaxed'] as const).map((sp) => (
            <Button
              key={sp}
              type="button"
              variant={design.spacing === sp ? 'default' : 'outline'}
              className="min-h-11 capitalize"
              onClick={() => {
                const lineHeight = sp === 'compact' ? 1.2 : sp === 'relaxed' ? 1.42 : 1.3;
                onChange({ ...design, spacing: sp, lineHeight });
              }}
            >
              {sp}
            </Button>
          ))}
        </div>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div>
            <Label htmlFor="design-line-height">Line height: {design.lineHeight.toFixed(2)}</Label>
            <input id="design-line-height" type="range" min={1.1} max={1.6} step={0.02} value={design.lineHeight} onChange={(e) => onChange({ ...design, lineHeight: Number(e.target.value) })} className="mt-2 h-11 w-full accent-blue-700" />
          </div>
          <div>
            <Label htmlFor="design-density">Density multiplier: {design.density.toFixed(2)}</Label>
            <input id="design-density" type="range" min={0.85} max={1.2} step={0.01} value={design.density} onChange={(e) => onChange({ ...design, density: Number(e.target.value) })} className="mt-2 h-11 w-full accent-blue-700" />
          </div>
        </div>
      </div>

      <div>
        <p className="text-sm font-semibold text-slate-900 dark:text-white">Page breaks</p>
        <p className="text-xs text-slate-500">Force a new page before chosen sections when your resume spans two pages.</p>
        <div className="mt-2 flex flex-wrap gap-2">
          {orderForTemplate(getTemplateBySlug(design.templateSlug) ?? getTemplateBySlug('ats-classic')!).filter((k) => !design.pageBreakBefore.includes(k)).slice(0, 6).map((k) => (
            <button key={k} type="button" onClick={() => onChange({ ...design, pageBreakBefore: [...design.pageBreakBefore, k] })} className="min-h-11 rounded-md border border-slate-300 px-3 text-xs hover:bg-slate-50 dark:border-slate-600 dark:hover:bg-slate-800">
              Break before {k}
            </button>
          ))}
        </div>
        {design.pageBreakBefore.length > 0 ? (
          <div className="mt-2 flex flex-wrap gap-2">
            {design.pageBreakBefore.map((k) => (
              <button key={k} type="button" onClick={() => onChange({ ...design, pageBreakBefore: design.pageBreakBefore.filter((x) => x !== k) })} className="min-h-11 rounded-md bg-blue-50 px-3 text-xs font-medium text-[#1D4ED8] dark:bg-blue-950 dark:text-blue-200">
                Remove break: {k} ×
              </button>
            ))}
          </div>
        ) : null}
      </div>
    </div>
  );
}
