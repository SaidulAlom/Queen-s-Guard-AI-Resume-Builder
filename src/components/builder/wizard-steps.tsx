'use client';

import { useState } from 'react';
import {
  ArrowLeft, ArrowRight, CheckCircle2, Circle, Download, FileSearch, Palette, Sparkles,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Alert } from '@/components/ui/alert';
import type { ResumeContent, ResumeFlow } from '@/features/resume/schema';
import { findAllPlaceholders } from '@/features/resume/facts';
import { getSuggestedPackForFlow } from '@/features/resume/phrase-library';
import { newId } from '@/lib/id';
import {
  PersonalEditor, SummaryEditor, ExperienceEditor, InternshipsEditor, VolunteerEditor,
  EducationEditor, ProjectsEditor, SkillsEditor, CertificationsEditor, AchievementsEditor,
  LanguagesEditor, PublicationsEditor,
} from './content-sections';
import { PhrasePicker } from './phrase-picker';
import type { AiModalRequest } from './ai-helper-modal';

export type WizardStepKey =
  | 'heading'
  | 'experience'
  | 'education'
  | 'skills'
  | 'summary'
  | 'extras'
  | 'finalize';

interface WizardStepDef {
  key: WizardStepKey;
  label: string;
  title: string;
  subtitle: string;
}

const STEPS_BASE: WizardStepDef[] = [
  { key: 'heading', label: 'Heading', title: 'How should recruiters contact you?', subtitle: 'Add your real name, target headline, phone, email, and city.' },
  { key: 'experience', label: 'Experience', title: 'Share your work history & projects', subtitle: 'List your real roles or college projects. Use the starter phrases on the right if you get stuck.' },
  { key: 'education', label: 'Education', title: 'Add your education details', subtitle: 'Start with your most recent degree, college name, dates, and optional score/CGPA.' },
  { key: 'skills', label: 'Skills', title: 'Highlight your relevant skills', subtitle: 'Pick real tools and strengths you are comfortable discussing in an interview.' },
  { key: 'summary', label: 'Summary', title: 'Write a short, honest summary', subtitle: '2–3 crisp lines describing who you are, what you know, and the role you want.' },
  { key: 'extras', label: 'Extras', title: 'Certifications, achievements & more (optional)', subtitle: 'Skip anything that does not apply — empty sections are automatically hidden.' },
  { key: 'finalize', label: 'Finalize', title: 'Review & download your resume', subtitle: 'Check your completion list below, adjust design, check ATS readiness, and export PDF, DOCX, or TXT.' },
];

export function WizardSteps({
  content,
  flow,
  onMutateContent,
  onAiRequest,
  onJumpTab,
}: {
  content: ResumeContent;
  flow: ResumeFlow;
  onMutateContent: (updater: (prev: ResumeContent) => ResumeContent, opts?: { groupKey?: string; forceSnapshot?: boolean }) => void;
  onAiRequest: (req: AiModalRequest) => void;
  onJumpTab: (tab: 'design' | 'analyze' | 'tailor' | 'export') => void;
}) {
  const [stepIdx, setStepIdx] = useState(0);
  const steps = flow === 'fresher'
    ? STEPS_BASE.map((s) =>
        s.key === 'experience'
          ? { ...s, label: 'Projects & exp', title: 'Projects, internships & experience', subtitle: 'As a fresher, projects sit right up front. Add college or personal projects, internships, or any work experience.' }
          : s,
      )
    : STEPS_BASE;

  const cur = steps[stepIdx] ?? steps[0]!;
  const prevStep = stepIdx > 0 ? steps[stepIdx - 1] : undefined;
  const nextStep = stepIdx < steps.length - 1 ? steps[stepIdx + 1] : undefined;

  const defaultRoleId = getSuggestedPackForFlow(flow);
  const placeholders = findAllPlaceholders(content);

  const checks = [
    { key: 'heading', label: 'Name & contact details', done: Boolean(content.personal.fullName.trim() && (content.personal.email.trim() || content.personal.phone.trim())) },
    { key: 'experience', label: flow === 'fresher' ? 'At least 1 project, internship, or role' : 'At least 1 work role or project', done: content.experience.some((e) => e.role.trim() || e.company.trim()) || content.projects.some((p) => p.name.trim()) || content.internships.some((i) => i.role.trim() || i.company.trim()) },
    { key: 'education', label: 'Education added', done: content.education.some((e) => e.degree.trim() || e.institution.trim()) },
    { key: 'skills', label: 'At least 3 skills listed', done: content.technicalSkills.length + content.softSkills.length >= 3 },
    { key: 'summary', label: 'Professional summary written', done: content.summary.trim().length >= 30 },
  ];
  const doneCount = checks.filter((c) => c.done).length;
  const percent = Math.round((doneCount / checks.length) * 100);

  function addBulletToBestEntry(phrase: string) {
    onMutateContent((c) => {
      if (flow === 'fresher' && c.projects.length > 0) {
        const first = c.projects[0]!;
        return {
          ...c,
          projects: [
            { ...first, bullets: [...first.bullets.filter((b) => b.trim().length > 0), phrase] },
            ...c.projects.slice(1),
          ],
        };
      }
      if (c.experience.length > 0) {
        const first = c.experience[0]!;
        return {
          ...c,
          experience: [
            { ...first, bullets: [...first.bullets.filter((b) => b.trim().length > 0), phrase] },
            ...c.experience.slice(1),
          ],
        };
      }
      if (flow === 'fresher') {
        return {
          ...c,
          projects: [{ id: newId(), name: '', techStack: '', url: '', startDate: '', endDate: '', bullets: [phrase] }],
        };
      }
      return {
        ...c,
        experience: [{ id: newId(), role: '', company: '', location: '', startDate: '', endDate: '', current: false, bullets: [phrase] }],
      };
    }, { groupKey: `phrase-bullet-${Date.now()}`, forceSnapshot: true });
  }

  return (
    <div className="space-y-4">
      {/* Progress bar & step navigator */}
      <div className="rounded-lg border border-slate-200 bg-white p-3.5 dark:border-slate-700 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-semibold text-slate-900 dark:text-white">
            Step {stepIdx + 1} of {steps.length} · {cur.label}
          </span>
          <Badge variant={percent === 100 ? 'free' : 'neutral'}>{percent}% complete</Badge>
        </div>
        <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800" aria-hidden="true">
          <div className="h-full rounded-full bg-[#1D4ED8] transition-all duration-300" style={{ width: `${Math.max(8, percent)}%` }} />
        </div>
        <nav aria-label="Resume wizard steps" className="mt-3 flex flex-wrap gap-1.5">
          {steps.map((s, idx) => {
            const active = idx === stepIdx;
            const match = checks.find((c) => c.key === s.key);
            return (
              <button
                key={s.key}
                type="button"
                aria-current={active ? 'step' : undefined}
                onClick={() => setStepIdx(idx)}
                className={`inline-flex min-h-9 items-center gap-1.5 rounded-full border px-2.5 text-xs font-medium transition-colors ${
                  active
                    ? 'border-[#1D4ED8] bg-[#1D4ED8] text-white'
                    : match?.done
                      ? 'border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200'
                      : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-slate-300 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                }`}
              >
                <span className="font-semibold">{idx + 1}.</span> {s.label}
              </button>
            );
          })}
        </nav>
      </div>

      {/* Active step card */}
      <section className="space-y-4 rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-900">
        <div>
          <h3 className="text-lg font-bold text-slate-900 dark:text-white">{cur.title}</h3>
          <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">{cur.subtitle}</p>
        </div>

        {cur.key === 'heading' ? (
          <PersonalEditor
            value={content.personal}
            onChange={(p) => onMutateContent((c) => ({ ...c, personal: p }), { groupKey: 'personal' })}
          />
        ) : null}

        {cur.key === 'experience' ? (
          <div className="space-y-5">
            {flow === 'fresher' ? (
              <>
                <div className="space-y-2">
                  <h4 className="text-sm font-semibold text-slate-900 dark:text-white">Projects</h4>
                  <ProjectsEditor
                    items={content.projects}
                    onChange={(items) => onMutateContent((c) => ({ ...c, projects: items }), { groupKey: 'proj-items', forceSnapshot: true })}
                    onAiBullet={(itemId, bi) => onAiRequest({ task: 'bullets', fieldId: `proj:${itemId}:b:${bi}` })}
                  />
                </div>
                <div className="space-y-2 border-t pt-4 dark:border-slate-800">
                  <h4 className="text-sm font-semibold text-slate-900 dark:text-white">Internships</h4>
                  <InternshipsEditor
                    items={content.internships}
                    onChange={(items) => onMutateContent((c) => ({ ...c, internships: items }), { groupKey: 'intern-items', forceSnapshot: true })}
                    onAiBullet={(itemId, bi) => onAiRequest({ task: 'bullets', fieldId: `intern:${itemId}:b:${bi}` })}
                  />
                </div>
                <div className="space-y-2 border-t pt-4 dark:border-slate-800">
                  <h4 className="text-sm font-semibold text-slate-900 dark:text-white">Work experience (if any)</h4>
                  <ExperienceEditor
                    items={content.experience}
                    onChange={(items) => onMutateContent((c) => ({ ...c, experience: items }), { groupKey: 'exp-items', forceSnapshot: true })}
                    onAiBullet={(itemId, bi) => onAiRequest({ task: 'bullets', fieldId: `exp:${itemId}:b:${bi}` })}
                  />
                </div>
              </>
            ) : (
              <>
                <div className="space-y-2">
                  <h4 className="text-sm font-semibold text-slate-900 dark:text-white">Work experience</h4>
                  <ExperienceEditor
                    items={content.experience}
                    onChange={(items) => onMutateContent((c) => ({ ...c, experience: items }), { groupKey: 'exp-items', forceSnapshot: true })}
                    onAiBullet={(itemId, bi) => onAiRequest({ task: 'bullets', fieldId: `exp:${itemId}:b:${bi}` })}
                  />
                </div>
                <div className="space-y-2 border-t pt-4 dark:border-slate-800">
                  <h4 className="text-sm font-semibold text-slate-900 dark:text-white">Projects (optional)</h4>
                  <ProjectsEditor
                    items={content.projects}
                    onChange={(items) => onMutateContent((c) => ({ ...c, projects: items }), { groupKey: 'proj-items', forceSnapshot: true })}
                    onAiBullet={(itemId, bi) => onAiRequest({ task: 'bullets', fieldId: `proj:${itemId}:b:${bi}` })}
                  />
                </div>
              </>
            )}

            <PhrasePicker
              kind="bullets"
              defaultRoleId={defaultRoleId}
              title={flow === 'fresher' ? 'Pre-written project & fresher bullets (adds to first entry)' : 'Pre-written experience bullets (adds to first role)'}
              onSelect={addBulletToBestEntry}
            />
          </div>
        ) : null}

        {cur.key === 'education' ? (
          <EducationEditor
            items={content.education}
            onChange={(items) => onMutateContent((c) => ({ ...c, education: items }), { groupKey: 'edu-items', forceSnapshot: true })}
          />
        ) : null}

        {cur.key === 'skills' ? (
          <div className="space-y-4">
            <SkillsEditor
              label="Technical skills"
              skills={content.technicalSkills}
              onChange={(s) => onMutateContent((c) => ({ ...c, technicalSkills: s }), { groupKey: 'tech-skills', forceSnapshot: true })}
            />
            <SkillsEditor
              label="Soft skills"
              skills={content.softSkills}
              onChange={(s) => onMutateContent((c) => ({ ...c, softSkills: s }), { groupKey: 'soft-skills', forceSnapshot: true })}
            />
            <PhrasePicker
              kind="skills"
              defaultRoleId={defaultRoleId}
              existingItems={[...content.technicalSkills, ...content.softSkills]}
              onSelect={(skill) => {
                onMutateContent((c) => {
                  if (c.technicalSkills.some((x) => x.toLowerCase() === skill.toLowerCase())) return c;
                  return { ...c, technicalSkills: [...c.technicalSkills, skill] };
                }, { groupKey: `phrase-skill-${skill}`, forceSnapshot: true });
              }}
            />
          </div>
        ) : null}

        {cur.key === 'summary' ? (
          <div className="space-y-4">
            <SummaryEditor
              value={content.summary}
              onChange={(v) => onMutateContent((c) => ({ ...c, summary: v }), { groupKey: 'summary' })}
              onAiClick={() => onAiRequest({ task: 'summary', fieldId: 'summary' })}
            />
            <PhrasePicker
              kind="summaries"
              defaultRoleId={defaultRoleId}
              title="Ready-made summary starters (replaces summary — edit to fit your facts)"
              onSelect={(summary) => onMutateContent((c) => ({ ...c, summary }), { groupKey: `phrase-summary-${Date.now()}`, forceSnapshot: true })}
            />
          </div>
        ) : null}

        {cur.key === 'extras' ? (
          <div className="space-y-5">
            <div className="space-y-2">
              <h4 className="text-sm font-semibold text-slate-900 dark:text-white">Certifications</h4>
              <CertificationsEditor items={content.certifications} onChange={(items) => onMutateContent((c) => ({ ...c, certifications: items }), { groupKey: 'certs', forceSnapshot: true })} />
            </div>
            <div className="space-y-2 border-t pt-4 dark:border-slate-800">
              <h4 className="text-sm font-semibold text-slate-900 dark:text-white">Achievements</h4>
              <AchievementsEditor items={content.achievements} onChange={(items) => onMutateContent((c) => ({ ...c, achievements: items }), { groupKey: 'ach', forceSnapshot: true })} />
            </div>
            <div className="space-y-2 border-t pt-4 dark:border-slate-800">
              <h4 className="text-sm font-semibold text-slate-900 dark:text-white">Languages</h4>
              <LanguagesEditor items={content.languages} onChange={(items) => onMutateContent((c) => ({ ...c, languages: items }), { groupKey: 'langs', forceSnapshot: true })} />
            </div>
            <div className="space-y-2 border-t pt-4 dark:border-slate-800">
              <h4 className="text-sm font-semibold text-slate-900 dark:text-white">Volunteer experience</h4>
              <VolunteerEditor items={content.volunteer} onChange={(items) => onMutateContent((c) => ({ ...c, volunteer: items }), { groupKey: 'vol-items', forceSnapshot: true })} onAiBullet={(itemId, bi) => onAiRequest({ task: 'bullets', fieldId: `vol:${itemId}:b:${bi}` })} />
            </div>
            <div className="space-y-2 border-t pt-4 dark:border-slate-800">
              <h4 className="text-sm font-semibold text-slate-900 dark:text-white">Publications</h4>
              <PublicationsEditor items={content.publications} onChange={(items) => onMutateContent((c) => ({ ...c, publications: items }), { groupKey: 'pubs', forceSnapshot: true })} />
            </div>
          </div>
        ) : null}

        {cur.key === 'finalize' ? (
          <div className="space-y-4">
            <ul className="space-y-2">
              {checks.map((c) => (
                <li key={c.key} className="flex items-center justify-between gap-2 rounded-md border border-slate-200 px-3 py-2 text-sm dark:border-slate-700">
                  <span className="flex items-center gap-2 text-slate-800 dark:text-slate-100">
                    {c.done ? <CheckCircle2 className="h-4 w-4 shrink-0 text-[#15803D]" /> : <Circle className="h-4 w-4 shrink-0 text-slate-400" />}
                    {c.label}
                  </span>
                  {!c.done ? (
                    <button
                      type="button"
                      onClick={() => setStepIdx(steps.findIndex((s) => s.key === c.key))}
                      className="min-h-9 rounded px-2 text-xs font-semibold text-[#1D4ED8] hover:underline"
                    >
                      Fix →
                    </button>
                  ) : null}
                </li>
              ))}
            </ul>

            {placeholders.length > 0 ? (
              <Alert variant="warning" title={`${placeholders.length} placeholder marker${placeholders.length > 1 ? 's' : ''} left`}>
                Replace placeholders like <code>{placeholders[0]}</code> with real details before exporting your resume.
              </Alert>
            ) : null}

            <div className="grid gap-2.5 sm:grid-cols-2">
              <Button type="button" variant="outline" className="min-h-12 justify-start" onClick={() => onJumpTab('design')}>
                <Palette className="h-4 w-4 text-[#1D4ED8]" /> Customize template &amp; design
              </Button>
              <Button type="button" variant="outline" className="min-h-12 justify-start" onClick={() => onJumpTab('analyze')}>
                <FileSearch className="h-4 w-4 text-[#1D4ED8]" /> Check ATS score (free)
              </Button>
              <Button type="button" variant="outline" className="min-h-12 justify-start" onClick={() => onJumpTab('tailor')}>
                <Sparkles className="h-4 w-4 text-[#1D4ED8]" /> Tailor to a job description
              </Button>
              <Button type="button" className="min-h-12 justify-start" onClick={() => onJumpTab('export')}>
                <Download className="h-4 w-4" /> Download PDF / DOCX / TXT
              </Button>
            </div>
          </div>
        ) : null}

        {/* Back / Next footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-4 dark:border-slate-800">
          <Button
            type="button"
            variant="outline"
            className="min-h-11"
            disabled={!prevStep}
            onClick={() => setStepIdx((i) => Math.max(0, i - 1))}
          >
            <ArrowLeft className="h-4 w-4" /> {prevStep ? `Back: ${prevStep.label}` : 'Back'}
          </Button>
          {nextStep ? (
            <Button
              type="button"
              className="min-h-11"
              onClick={() => setStepIdx((i) => Math.min(steps.length - 1, i + 1))}
            >
              Next: {nextStep.label} <ArrowRight className="h-4 w-4" />
            </Button>
          ) : (
            <Button type="button" className="min-h-11" onClick={() => onJumpTab('export')}>
              Go to Export <Download className="h-4 w-4" />
            </Button>
          )}
        </div>
      </section>
    </div>
  );
}
