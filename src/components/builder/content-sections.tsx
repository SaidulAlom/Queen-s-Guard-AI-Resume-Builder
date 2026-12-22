'use client';

import React, { useState } from 'react';
import { Plus, Trash2, ArrowUp, ArrowDown, X, Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import type {
  ExperienceItem,
  EducationItem,
  ProjectItem,
  CertificationItem,
  AchievementItem,
  LanguageItem,
  PublicationItem,
  CustomSection,
  PersonalInfo,
} from '@/features/resume/schema';
import { newExperienceItem, newEducationItem, newProjectItem } from '@/features/resume/schema';
import { newId } from '@/lib/id';

export function Field({ label, htmlFor, children, hint, className }: { label: string; htmlFor?: string; children: React.ReactNode; hint?: string; className?: string }) {
  return (
    <div className={className}>
      {htmlFor ? <Label htmlFor={htmlFor} className="mb-1 block">{label}</Label> : <span className="mb-1 block text-sm font-medium text-slate-800 dark:text-slate-200">{label}</span>}
      {children}
      {hint ? <p className="mt-1 text-xs text-slate-500">{hint}</p> : null}
    </div>
  );
}

const inputCls = 'min-h-11';
const btnSmall = 'min-h-11';

function reorderArray<T>(arr: T[], from: number, to: number): T[] {
  if (to < 0 || to >= arr.length) return arr;
  const copy = [...arr];
  const [moved] = copy.splice(from, 1);
  copy.splice(to, 0, moved!);
  return copy;
}

function ItemShell({
  title, subtitle, index, total, onMove, onRemove, removeLabel, children,
}: {
  title: string;
  subtitle?: string;
  index: number;
  total: number;
  onMove: (from: number, to: number) => void;
  onRemove: () => void;
  removeLabel: string;
  children: React.ReactNode;
}) {
  return (
    <details open className="rounded-lg border border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900">
      <summary className="flex min-h-12 cursor-pointer list-none flex-wrap items-center justify-between gap-2 px-4 py-2.5 [&::-webkit-details-marker]:hidden">
        <span className="text-sm font-semibold text-slate-900 dark:text-white">
          {title} {subtitle ? <span className="ml-1 font-normal text-slate-500">· {subtitle}</span> : null}
        </span>
        <div className="flex items-center gap-1" onClick={(e) => e.preventDefault()}>
          <button type="button" aria-label={`Move ${title} up`} disabled={index === 0} onClick={() => onMove(index, index - 1)} className="inline-flex h-11 w-11 items-center justify-center rounded-md text-slate-600 hover:bg-slate-100 disabled:opacity-40 dark:text-slate-300 dark:hover:bg-slate-800">
            <ArrowUp className="h-4 w-4" />
          </button>
          <button type="button" aria-label={`Move ${title} down`} disabled={index === total - 1} onClick={() => onMove(index, index + 1)} className="inline-flex h-11 w-11 items-center justify-center rounded-md text-slate-600 hover:bg-slate-100 disabled:opacity-40 dark:text-slate-300 dark:hover:bg-slate-800">
            <ArrowDown className="h-4 w-4" />
          </button>
          <button type="button" aria-label={removeLabel} onClick={onRemove} className="inline-flex h-11 w-11 items-center justify-center rounded-md text-[#B91C1C] hover:bg-red-50 dark:hover:bg-red-950/40">
            <Trash2 className="h-4 w-4" />
          </button>
        </div>
      </summary>
      <div className="border-t border-slate-100 p-4 dark:border-slate-800">{children}</div>
    </details>
  );
}

function BulletsEditor({
  bullets, onChange, onAiBullet, prefix,
}: {
  bullets: string[];
  onChange: (next: string[]) => void;
  onAiBullet?: (index: number) => void;
  prefix: string;
}) {
  return (
    <div className="space-y-2.5 sm:col-span-2">
      <span className="block text-sm font-medium text-slate-800 dark:text-slate-200">What you actually did (bullets)</span>
      {bullets.map((b, bi) => (
        <div key={`${prefix}-b-${bi}`} className="flex flex-col gap-2 rounded-md border border-slate-100 p-2.5 sm:flex-row sm:items-start dark:border-slate-800">
          <div className="flex-1">
            <Label htmlFor={`${prefix}-b-input-${bi}`} className="sr-only">{`Bullet ${bi + 1}`}</Label>
            <Textarea
              id={`${prefix}-b-input-${bi}`}
              rows={2}
              value={b}
              placeholder="Example: Built a billing dashboard in React and Node.js that reduced manual invoice entry…"
              onChange={(e) => onChange(bullets.map((v, i) => (i === bi ? e.target.value.slice(0, 600) : v)))}
              className="min-h-11"
            />
          </div>
          <div className="flex flex-wrap gap-1.5 sm:flex-col">
            {onAiBullet ? (
              <Button type="button" variant="outline" size="sm" className={btnSmall} onClick={() => onAiBullet(bi)}>
                <Sparkles className="h-3.5 w-3.5" /> Improve
              </Button>
            ) : null}
            <Button type="button" variant="ghost" size="sm" className={btnSmall} onClick={() => onChange(bullets.filter((_, i) => i !== bi))} disabled={bullets.length <= 1}>
              Remove
            </Button>
          </div>
        </div>
      ))}
      <Button type="button" variant="secondary" size="sm" className={btnSmall} onClick={() => onChange([...bullets, ''])} disabled={bullets.length >= 15}>
        <Plus className="h-3.5 w-3.5" /> Add bullet
      </Button>
    </div>
  );
}

export function PersonalEditor({ value, onChange }: { value: PersonalInfo; onChange: (next: PersonalInfo) => void }) {
  const set = (k: keyof PersonalInfo, v: string) => onChange({ ...value, [k]: v });
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <Field label="Full name" htmlFor="p-fullName"><Input id="p-fullName" className={inputCls} value={value.fullName} onChange={(e) => set('fullName', e.target.value)} maxLength={120} /></Field>
      <Field label="Target role / headline" htmlFor="p-headline" hint="Example: Software Engineer — Backend, or keep blank if unsure"><Input id="p-headline" className={inputCls} value={value.headline} onChange={(e) => set('headline', e.target.value)} maxLength={160} /></Field>
      <Field label="Email" htmlFor="p-email"><Input id="p-email" type="email" className={inputCls} value={value.email} onChange={(e) => set('email', e.target.value)} /></Field>
      <Field label="Phone" htmlFor="p-phone"><Input id="p-phone" type="tel" className={inputCls} value={value.phone} onChange={(e) => set('phone', e.target.value)} placeholder="+91 98765 43210" /></Field>
      <Field label="City / Location" htmlFor="p-location"><Input id="p-location" className={inputCls} value={value.location} onChange={(e) => set('location', e.target.value)} placeholder="Guwahati, Assam" /></Field>
      <Field label="Website / Portfolio" htmlFor="p-website"><Input id="p-website" className={inputCls} value={value.website} onChange={(e) => set('website', e.target.value)} placeholder="https://…" /></Field>
      <Field label="LinkedIn URL" htmlFor="p-linkedin"><Input id="p-linkedin" className={inputCls} value={value.linkedin} onChange={(e) => set('linkedin', e.target.value)} /></Field>
      <Field label="GitHub / other link" htmlFor="p-github"><Input id="p-github" className={inputCls} value={value.github} onChange={(e) => set('github', e.target.value)} /></Field>
    </div>
  );
}

export function SummaryEditor({ value, onChange, onAiClick }: { value: string; onChange: (v: string) => void; onAiClick?: () => void }) {
  return (
    <div>
      <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
        <Label htmlFor="resume-summary">Professional summary</Label>
        {onAiClick ? <Button type="button" variant="outline" size="sm" className={btnSmall} onClick={onAiClick}><Sparkles className="h-3.5 w-3.5" /> Draft / improve with AI</Button> : null}
      </div>
      <Textarea id="resume-summary" rows={4} maxLength={2400} value={value} onChange={(e) => onChange(e.target.value)} placeholder="2–3 honest sentences: your background, real strengths and the kind of role you’re applying for. Missing numbers? Leave them out or ask yourself — don’t invent." className="min-h-24" />
      <p className="mt-1 text-right text-xs text-slate-500">{value.length}/2400 characters</p>
    </div>
  );
}

function WorkListEditor({
  items, onChange, noun, prefix, onAiBullet,
}: {
  items: ExperienceItem[];
  onChange: (items: ExperienceItem[]) => void;
  noun: string;
  prefix: string;
  onAiBullet?: (itemId: string, bulletIndex: number) => void;
}) {
  const patch = (idx: number, p: Partial<ExperienceItem>) => onChange(items.map((it, i) => (i === idx ? { ...it, ...p } : it)));
  return (
    <div className="space-y-3">
      {items.map((it, idx) => (
        <ItemShell
          key={it.id}
          title={it.role || `${noun} ${idx + 1}`}
          subtitle={it.company}
          index={idx}
          total={items.length}
          onMove={(f, t) => onChange(reorderArray(items, f, t))}
          onRemove={() => onChange(items.filter((_, i) => i !== idx))}
          removeLabel={`Remove ${noun} ${idx + 1}`}
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Job title / role" htmlFor={`${prefix}-${it.id}-role`}><Input id={`${prefix}-${it.id}-role`} className={inputCls} value={it.role} onChange={(e) => patch(idx, { role: e.target.value })} maxLength={160} /></Field>
            <Field label="Company / organisation" htmlFor={`${prefix}-${it.id}-company`}><Input id={`${prefix}-${it.id}-company`} className={inputCls} value={it.company} onChange={(e) => patch(idx, { company: e.target.value })} maxLength={180} /></Field>
            <Field label="Location" htmlFor={`${prefix}-${it.id}-location`}><Input id={`${prefix}-${it.id}-location`} className={inputCls} value={it.location} onChange={(e) => patch(idx, { location: e.target.value })} maxLength={140} /></Field>
            <div className="grid grid-cols-2 gap-2">
              <Field label="Start date" htmlFor={`${prefix}-${it.id}-start`}><Input id={`${prefix}-${it.id}-start`} className={inputCls} value={it.startDate} onChange={(e) => patch(idx, { startDate: e.target.value })} placeholder="Jun 2023" /></Field>
              <Field label="End date" htmlFor={`${prefix}-${it.id}-end`}><Input id={`${prefix}-${it.id}-end`} className={inputCls} value={it.current ? 'Present' : it.endDate} disabled={it.current} onChange={(e) => patch(idx, { endDate: e.target.value })} placeholder="Present" /></Field>
            </div>
            <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm sm:col-span-2">
              <input type="checkbox" checked={it.current} onChange={(e) => patch(idx, { current: e.target.checked, endDate: e.target.checked ? 'Present' : '' })} className="h-4 w-4 accent-blue-700" />
              I currently work here
            </label>
            <BulletsEditor prefix={`${prefix}-${it.id}`} bullets={it.bullets} onChange={(bs) => patch(idx, { bullets: bs })} onAiBullet={onAiBullet ? (bi) => onAiBullet(it.id, bi) : undefined} />
          </div>
        </ItemShell>
      ))}
      <Button type="button" variant="outline" size="md" className="min-h-11" onClick={() => onChange([...items, newExperienceItem()])} disabled={items.length >= 60}>
        <Plus className="h-4 w-4" /> Add {noun.toLowerCase()}
      </Button>
    </div>
  );
}

export const ExperienceEditor = (props: { items: ExperienceItem[]; onChange: (i: ExperienceItem[]) => void; onAiBullet?: (itemId: string, bulletIndex: number) => void }) =>
  <WorkListEditor {...props} noun="Role" prefix="exp" />;
export const InternshipsEditor = (props: { items: ExperienceItem[]; onChange: (i: ExperienceItem[]) => void; onAiBullet?: (itemId: string, bulletIndex: number) => void }) =>
  <WorkListEditor {...props} noun="Internship" prefix="intern" />;
export const VolunteerEditor = (props: { items: ExperienceItem[]; onChange: (i: ExperienceItem[]) => void; onAiBullet?: (itemId: string, bulletIndex: number) => void }) =>
  <WorkListEditor {...props} noun="Volunteer role" prefix="vol" />;

export function EducationEditor({ items, onChange }: { items: EducationItem[]; onChange: (i: EducationItem[]) => void }) {
  const patch = (idx: number, p: Partial<EducationItem>) => onChange(items.map((it, i) => (i === idx ? { ...it, ...p } : it)));
  return (
    <div className="space-y-3">
      {items.map((it, idx) => (
        <ItemShell key={it.id} title={it.degree || `Education ${idx + 1}`} subtitle={it.institution} index={idx} total={items.length} onMove={(f, t) => onChange(reorderArray(items, f, t))} onRemove={() => onChange(items.filter((_, i) => i !== idx))} removeLabel={`Remove education ${idx + 1}`}>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Degree / qualification" htmlFor={`edu-${it.id}-deg`}><Input id={`edu-${it.id}-deg`} className={inputCls} value={it.degree} onChange={(e) => patch(idx, { degree: e.target.value })} placeholder="B.Tech" /></Field>
            <Field label="Field of study" htmlFor={`edu-${it.id}-fos`}><Input id={`edu-${it.id}-fos`} className={inputCls} value={it.fieldOfStudy} onChange={(e) => patch(idx, { fieldOfStudy: e.target.value })} placeholder="Computer Science" /></Field>
            <Field label="Institution / university" htmlFor={`edu-${it.id}-inst`} className="sm:col-span-2"><Input id={`edu-${it.id}-inst`} className={inputCls} value={it.institution} onChange={(e) => patch(idx, { institution: e.target.value })} /></Field>
            <Field label="Location" htmlFor={`edu-${it.id}-loc`}><Input id={`edu-${it.id}-loc`} className={inputCls} value={it.location} onChange={(e) => patch(idx, { location: e.target.value })} /></Field>
            <div className="grid grid-cols-2 gap-2">
              <Field label="Start date" htmlFor={`edu-${it.id}-start`}><Input id={`edu-${it.id}-start`} className={inputCls} value={it.startDate} onChange={(e) => patch(idx, { startDate: e.target.value })} placeholder="2022" /></Field>
              <Field label="End / grad year" htmlFor={`edu-${it.id}-end`}><Input id={`edu-${it.id}-end`} className={inputCls} value={it.endDate} onChange={(e) => patch(idx, { endDate: e.target.value })} placeholder="2026" /></Field>
            </div>
            <Field label="Grade / CGPA / % (only real)" htmlFor={`edu-${it.id}-grade`} hint="Leave blank if you don’t want to list it" className="sm:col-span-2"><Input id={`edu-${it.id}-grade`} className={inputCls} value={it.grade} onChange={(e) => patch(idx, { grade: e.target.value })} placeholder="8.2 CGPA" /></Field>
            <BulletsEditor prefix={`edu-${it.id}`} bullets={it.bullets} onChange={(bs) => patch(idx, { bullets: bs })} />
          </div>
        </ItemShell>
      ))}
      <Button type="button" variant="outline" size="md" className="min-h-11" onClick={() => onChange([...items, newEducationItem()])} disabled={items.length >= 40}>
        <Plus className="h-4 w-4" /> Add education
      </Button>
    </div>
  );
}

export function ProjectsEditor({ items, onChange, onAiBullet }: { items: ProjectItem[]; onChange: (i: ProjectItem[]) => void; onAiBullet?: (itemId: string, bulletIndex: number) => void }) {
  const patch = (idx: number, p: Partial<ProjectItem>) => onChange(items.map((it, i) => (i === idx ? { ...it, ...p } : it)));
  return (
    <div className="space-y-3">
      {items.map((it, idx) => (
        <ItemShell key={it.id} title={it.name || `Project ${idx + 1}`} subtitle={it.techStack} index={idx} total={items.length} onMove={(f, t) => onChange(reorderArray(items, f, t))} onRemove={() => onChange(items.filter((_, i) => i !== idx))} removeLabel={`Remove project ${idx + 1}`}>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Project name" htmlFor={`proj-${it.id}-name`}><Input id={`proj-${it.id}-name`} className={inputCls} value={it.name} onChange={(e) => patch(idx, { name: e.target.value })} /></Field>
            <Field label="Tech stack / tools used" htmlFor={`proj-${it.id}-stack`}><Input id={`proj-${it.id}-stack`} className={inputCls} value={it.techStack} onChange={(e) => patch(idx, { techStack: e.target.value })} placeholder="Python, React, PostgreSQL" /></Field>
            <Field label="Project link (optional)" htmlFor={`proj-${it.id}-url`}><Input id={`proj-${it.id}-url`} className={inputCls} value={it.url} onChange={(e) => patch(idx, { url: e.target.value })} placeholder="https://github.com/…" /></Field>
            <div className="grid grid-cols-2 gap-2">
              <Field label="Start" htmlFor={`proj-${it.id}-s`}><Input id={`proj-${it.id}-s`} className={inputCls} value={it.startDate} onChange={(e) => patch(idx, { startDate: e.target.value })} /></Field>
              <Field label="End" htmlFor={`proj-${it.id}-e`}><Input id={`proj-${it.id}-e`} className={inputCls} value={it.endDate} onChange={(e) => patch(idx, { endDate: e.target.value })} /></Field>
            </div>
            <BulletsEditor prefix={`proj-${it.id}`} bullets={it.bullets} onChange={(bs) => patch(idx, { bullets: bs })} onAiBullet={onAiBullet ? (bi) => onAiBullet(it.id, bi) : undefined} />
          </div>
        </ItemShell>
      ))}
      <Button type="button" variant="outline" size="md" className="min-h-11" onClick={() => onChange([...items, newProjectItem()])} disabled={items.length >= 60}>
        <Plus className="h-4 w-4" /> Add project
      </Button>
    </div>
  );
}

export function SkillsEditor({ skills, onChange, label }: { skills: string[]; onChange: (s: string[]) => void; label: string }) {
  const [input, setInput] = useState('');
  const addRaw = (raw: string) => {
    const parts = raw.split(',').map((p) => p.trim()).filter(Boolean);
    const next = [...skills];
    for (const p of parts) {
      if (p.length > 70 || next.length >= 100) continue;
      if (!next.some((s) => s.toLowerCase() === p.toLowerCase())) next.push(p);
    }
    onChange(next);
    setInput('');
  };
  return (
    <div>
      <Label htmlFor={`skills-in-${label.replace(/\s+/g, '-')}`}>{label} (press Enter or separate with commas)</Label>
      <div className="mt-2 flex flex-wrap gap-2">
        {skills.map((s, i) => (
          <span key={`${s}-${i}`} className="inline-flex items-center gap-1 rounded-md bg-blue-50 px-2.5 py-1.5 text-xs font-medium text-[#1D4ED8] dark:bg-blue-950 dark:text-blue-200">
            {s}
            <button type="button" onClick={() => onChange(skills.filter((_, idx) => idx !== i))} aria-label={`Remove skill ${s}`} className="ml-1 inline-flex h-6 w-6 items-center justify-center rounded hover:bg-blue-100 dark:hover:bg-blue-900">
              <X className="h-3 w-3" />
            </button>
          </span>
        ))}
        {skills.length === 0 ? <span className="text-xs text-slate-500">No skills added yet.</span> : null}
      </div>
      <div className="mt-2 flex gap-2">
        <Input
          id={`skills-in-${label.replace(/\s+/g, '-')}`}
          className="min-h-11 flex-1"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ',') {
              e.preventDefault();
              addRaw(input);
            }
          }}
          placeholder="Example: Excel, Tally, Python, GST filing"
        />
        <Button type="button" variant="secondary" size="md" className="min-h-11" onClick={() => addRaw(input)} disabled={!input.trim()}>Add</Button>
      </div>
      <p className="mt-1 text-xs text-slate-500">Only list skills you can discuss honestly in an interview.</p>
    </div>
  );
}

export function CertificationsEditor({ items, onChange }: { items: CertificationItem[]; onChange: (i: CertificationItem[]) => void }) {
  const patch = (idx: number, p: Partial<CertificationItem>) => onChange(items.map((it, i) => (i === idx ? { ...it, ...p } : it)));
  return (
    <div className="space-y-3">
      {items.map((it, idx) => (
        <ItemShell key={it.id} title={it.name || `Certificate ${idx + 1}`} subtitle={it.issuer} index={idx} total={items.length} onMove={(f, t) => onChange(reorderArray(items, f, t))} onRemove={() => onChange(items.filter((_, i) => i !== idx))} removeLabel={`Remove certificate ${idx + 1}`}>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Certificate name" htmlFor={`cert-${it.id}-n`}><Input id={`cert-${it.id}-n`} className={inputCls} value={it.name} onChange={(e) => patch(idx, { name: e.target.value })} /></Field>
            <Field label="Issuer" htmlFor={`cert-${it.id}-i`}><Input id={`cert-${it.id}-i`} className={inputCls} value={it.issuer} onChange={(e) => patch(idx, { issuer: e.target.value })} /></Field>
            <Field label="Date" htmlFor={`cert-${it.id}-d`}><Input id={`cert-${it.id}-d`} className={inputCls} value={it.date} onChange={(e) => patch(idx, { date: e.target.value })} /></Field>
            <Field label="Verification URL (optional)" htmlFor={`cert-${it.id}-u`}><Input id={`cert-${it.id}-u`} className={inputCls} value={it.url} onChange={(e) => patch(idx, { url: e.target.value })} /></Field>
          </div>
        </ItemShell>
      ))}
      <Button type="button" variant="outline" size="md" className="min-h-11" onClick={() => onChange([...items, { id: newId(), name: '', issuer: '', date: '', url: '', credentialId: '' }])} disabled={items.length >= 50}><Plus className="h-4 w-4" /> Add certificate</Button>
    </div>
  );
}

export function AchievementsEditor({ items, onChange }: { items: AchievementItem[]; onChange: (i: AchievementItem[]) => void }) {
  const patch = (idx: number, p: Partial<AchievementItem>) => onChange(items.map((it, i) => (i === idx ? { ...it, ...p } : it)));
  return (
    <div className="space-y-3">
      {items.map((it, idx) => (
        <ItemShell key={it.id} title={it.title || `Achievement ${idx + 1}`} subtitle={it.date} index={idx} total={items.length} onMove={(f, t) => onChange(reorderArray(items, f, t))} onRemove={() => onChange(items.filter((_, i) => i !== idx))} removeLabel={`Remove achievement ${idx + 1}`}>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Achievement title" htmlFor={`ach-${it.id}-t`}><Input id={`ach-${it.id}-t`} className={inputCls} value={it.title} onChange={(e) => patch(idx, { title: e.target.value })} /></Field>
            <Field label="Date" htmlFor={`ach-${it.id}-d`}><Input id={`ach-${it.id}-d`} className={inputCls} value={it.date} onChange={(e) => patch(idx, { date: e.target.value })} /></Field>
            <Field label="What happened (real details)" htmlFor={`ach-${it.id}-desc`} className="sm:col-span-2"><Textarea id={`ach-${it.id}-desc`} rows={2} value={it.description} onChange={(e) => patch(idx, { description: e.target.value })} /></Field>
          </div>
        </ItemShell>
      ))}
      <Button type="button" variant="outline" size="md" className="min-h-11" onClick={() => onChange([...items, { id: newId(), title: '', date: '', description: '' }])} disabled={items.length >= 50}><Plus className="h-4 w-4" /> Add achievement</Button>
    </div>
  );
}

export function LanguagesEditor({ items, onChange }: { items: LanguageItem[]; onChange: (i: LanguageItem[]) => void }) {
  return (
    <div className="space-y-3">
      {items.map((it, idx) => (
        <div key={it.id} className="flex flex-wrap items-end gap-3 rounded-lg border border-slate-200 p-3 dark:border-slate-700">
          <Field label="Language" htmlFor={`lang-${it.id}-n`} className="min-w-[140px] flex-1"><Input id={`lang-${it.id}-n`} className={inputCls} value={it.name} onChange={(e) => onChange(items.map((l, i) => (i === idx ? { ...l, name: e.target.value } : l)))} /></Field>
          <Field label="Proficiency" htmlFor={`lang-${it.id}-p`} className="min-w-[160px] flex-1">
            <select id={`lang-${it.id}-p`} value={it.proficiency} onChange={(e) => onChange(items.map((l, i) => (i === idx ? { ...l, proficiency: e.target.value } : l)))} className="min-h-11 w-full rounded-md border border-slate-300 bg-white px-3 text-sm dark:border-slate-600 dark:bg-slate-900">
              <option value="">Choose…</option>
              <option value="Native / Bilingual">Native / Bilingual</option>
              <option value="Fluent">Fluent</option>
              <option value="Professional working proficiency">Professional working proficiency</option>
              <option value="Conversational">Conversational</option>
              <option value="Basic">Basic</option>
            </select>
          </Field>
          <Button type="button" variant="ghost" size="icon" className="min-h-11 min-w-11" aria-label={`Remove language ${it.name || idx + 1}`} onClick={() => onChange(items.filter((_, i) => i !== idx))}><Trash2 className="h-4 w-4" /></Button>
        </div>
      ))}
      <Button type="button" variant="outline" size="md" className="min-h-11" onClick={() => onChange([...items, { id: newId(), name: '', proficiency: '' }])} disabled={items.length >= 30}><Plus className="h-4 w-4" /> Add language</Button>
    </div>
  );
}

export function PublicationsEditor({ items, onChange }: { items: PublicationItem[]; onChange: (i: PublicationItem[]) => void }) {
  const patch = (idx: number, p: Partial<PublicationItem>) => onChange(items.map((it, i) => (i === idx ? { ...it, ...p } : it)));
  return (
    <div className="space-y-3">
      {items.map((it, idx) => (
        <ItemShell key={it.id} title={it.title || `Publication ${idx + 1}`} subtitle={it.publisher} index={idx} total={items.length} onMove={(f, t) => onChange(reorderArray(items, f, t))} onRemove={() => onChange(items.filter((_, i) => i !== idx))} removeLabel={`Remove publication ${idx + 1}`}>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Title" htmlFor={`pub-${it.id}-t`}><Input id={`pub-${it.id}-t`} className={inputCls} value={it.title} onChange={(e) => patch(idx, { title: e.target.value })} /></Field>
            <Field label="Publisher / journal" htmlFor={`pub-${it.id}-p`}><Input id={`pub-${it.id}-p`} className={inputCls} value={it.publisher} onChange={(e) => patch(idx, { publisher: e.target.value })} /></Field>
            <Field label="Date" htmlFor={`pub-${it.id}-d`}><Input id={`pub-${it.id}-d`} className={inputCls} value={it.date} onChange={(e) => patch(idx, { date: e.target.value })} /></Field>
            <Field label="URL" htmlFor={`pub-${it.id}-u`}><Input id={`pub-${it.id}-u`} className={inputCls} value={it.url} onChange={(e) => patch(idx, { url: e.target.value })} /></Field>
          </div>
        </ItemShell>
      ))}
      <Button type="button" variant="outline" size="md" className="min-h-11" onClick={() => onChange([...items, { id: newId(), title: '', publisher: '', date: '', url: '', summary: '' }])} disabled={items.length >= 50}><Plus className="h-4 w-4" /> Add publication</Button>
    </div>
  );
}

export function CustomSectionsEditor({ sections, onChange }: { sections: CustomSection[]; onChange: (s: CustomSection[]) => void }) {
  return (
    <div className="space-y-5">
      {sections.map((cs, csIdx) => (
        <div key={cs.id} className="rounded-lg border border-blue-200 p-3 dark:border-blue-900">
          <div className="flex flex-wrap items-center gap-2">
            <Input aria-label={`Custom section ${csIdx + 1} title`} value={cs.title} maxLength={100} onChange={(e) => onChange(sections.map((s, i) => (i === csIdx ? { ...s, title: e.target.value } : s)))} className="min-h-11 flex-1 font-semibold" />
            <Button type="button" variant="ghost" size="sm" className="min-h-11" onClick={() => onChange(sections.filter((_, i) => i !== csIdx))}>Delete section</Button>
          </div>
          <div className="mt-3 space-y-3">
            {cs.items.map((item, itIdx) => (
              <div key={item.id} className="grid gap-3 rounded-md bg-slate-50 p-3 sm:grid-cols-2 dark:bg-slate-800/60">
                <Field label="Heading" htmlFor={`cus-${item.id}-h`}><Input id={`cus-${item.id}-h`} className={inputCls} value={item.heading} onChange={(e) => onChange(sections.map((s, i) => i !== csIdx ? s : { ...s, items: s.items.map((x, j) => (j === itIdx ? { ...x, heading: e.target.value } : x)) }))} /></Field>
                <Field label="Subheading" htmlFor={`cus-${item.id}-sh`}><Input id={`cus-${item.id}-sh`} className={inputCls} value={item.subheading} onChange={(e) => onChange(sections.map((s, i) => i !== csIdx ? s : { ...s, items: s.items.map((x, j) => (j === itIdx ? { ...x, subheading: e.target.value } : x)) }))} /></Field>
                <Field label="Date / range" htmlFor={`cus-${item.id}-dt`}><Input id={`cus-${item.id}-dt`} className={inputCls} value={item.dateRange} onChange={(e) => onChange(sections.map((s, i) => i !== csIdx ? s : { ...s, items: s.items.map((x, j) => (j === itIdx ? { ...x, dateRange: e.target.value } : x)) }))} /></Field>
                <BulletsEditor prefix={`cus-${item.id}`} bullets={item.bullets} onChange={(bs) => onChange(sections.map((s, i) => i !== csIdx ? s : { ...s, items: s.items.map((x, j) => (j === itIdx ? { ...x, bullets: bs } : x)) }))} />
                <div className="sm:col-span-2 flex justify-end">
                  <Button type="button" variant="ghost" size="sm" className="min-h-11" onClick={() => onChange(sections.map((s, i) => i !== csIdx ? s : { ...s, items: s.items.filter((_, j) => j !== itIdx) }))}>Remove item</Button>
                </div>
              </div>
            ))}
            <Button type="button" variant="secondary" size="sm" className="min-h-11" onClick={() => onChange(sections.map((s, i) => i !== csIdx ? s : { ...s, items: [...s.items, { id: newId(), heading: '', subheading: '', dateRange: '', description: '', bullets: [''] }] }))} disabled={cs.items.length >= 40}>
              <Plus className="h-3.5 w-3.5" /> Add entry to {cs.title}
            </Button>
          </div>
        </div>
      ))}
    </div>
  );
}

