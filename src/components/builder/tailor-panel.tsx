'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Target, Loader2, HelpCircle, Lock } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Alert } from '@/components/ui/alert';
import { DiffCard } from '@/components/diff-card';
import { ScoreRing } from '@/components/score-ring';
import { AiConsentCard } from '@/components/ai/ai-consent-card';
import type { ResumeContent } from '@/features/resume/schema';
import { getEditableTargetText } from '@/features/resume/facts';
import { ATS_DISCLAIMER } from '@/features/ats/scoring';
import { apiFetch, ClientApiError, newIdempotencyKey } from '@/lib/client-api';

interface TailorResp {
  suggestions: Array<{
    id: string;
    targetId: string;
    title: string;
    before: string;
    after: string;
    factIds: string[];
    warnings: string[];
    questions: string[];
  }>;
  recommendedSkills: Array<{ skill: string; question: string }>;
  questions: string[];
  creditsLeft: number;
  creditsUsed: number;
  pool: 'light' | 'deep';
  mode: 'live_provider' | 'local_deterministic';
  providerLabel: string;
  warningMessage?: string;
}

interface PlanCard {
  id: string;
  name: string;
  priceLabel: string;
  features: string[];
  termsLine: string;
}

export function TailorPanel({
  content,
  resumeId,
  tailoringEntitled,
  draftStorageKey,
  onApply,
  onConfirmSkill,
}: {
  content: ResumeContent;
  resumeId: string | null;
  tailoringEntitled: boolean;
  draftStorageKey: string;
  onApply: (targetId: string, text: string) => void;
  onConfirmSkill: (skill: string) => void;
}) {
  const [jd, setJd] = useState(() => '');
  const [company, setCompany] = useState('');
  const [roleTitle, setRoleTitle] = useState('');
  const [, setRestoredLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [needConsent, setNeedConsent] = useState(false);
  const [lockPlans, setLockPlans] = useState<PlanCard[] | null>(tailoringEntitled ? null : []);
  const [res, setRes] = useState<TailorResp | null>(null);
  const [items, setItems] = useState<TailorResp['suggestions']>([]);
  const [skillsLeft, setSkillsLeft] = useState<TailorResp['recommendedSkills']>([]);
  const [freeAnalysis, setFreeAnalysis] = useState<{ score: number; label: string; matched: string[]; missing: Array<{ keyword: string; required: boolean }> } | null>(null);

  // Restore typed JD from browser storage once on client mount (never lost on navigation/tabs).
  useEffect(() => {
    let active = true;
    const timer = setTimeout(() => {
      if (!active) return;
      try {
        const saved = JSON.parse(window.localStorage.getItem(`qg_jd_${draftStorageKey}`) || 'null') as { jd?: string; company?: string; roleTitle?: string } | null;
        if (saved) {
          if (saved.jd) setJd(saved.jd);
          if (saved.company) setCompany(saved.company);
          if (saved.roleTitle) setRoleTitle(saved.roleTitle);
        }
      } catch { /* ignore */ }
      setRestoredLoaded(true);
    }, 0);
    return () => { active = false; clearTimeout(timer); };
  }, [draftStorageKey]);

  function persistJd(nextJd: string, c = company, r = roleTitle) {
    try {
      window.localStorage.setItem(`qg_jd_${draftStorageKey}`, JSON.stringify({ jd: nextJd, company: c, roleTitle: r }));
    } catch { /* ignore quota */ }
  }

  async function runFreeMatch() {
    setBusy(true);
    setError(null);
    try {
      const out = await apiFetch<{ report: { score: number; scoreLabel: string; keywordMatches: Array<{ keyword: string }>; missingKeywords: Array<{ keyword: string; required: boolean }> } }>('/api/analyze', {
        method: 'POST',
        body: JSON.stringify({
          content,
          ...(resumeId ? { resumeId } : {}),
          ...(jd.trim() ? { jd: jd.trim() } : {}),
        }),
      });
      setFreeAnalysis({
        score: out.report.score,
        label: out.report.scoreLabel === 'job fit' ? 'Job fit estimate' : 'General readiness',
        matched: out.report.keywordMatches.map((k) => k.keyword),
        missing: out.report.missingKeywords,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not run analysis right now.');
    } finally {
      setBusy(false);
    }
  }

  async function runTailor() {
    setError(null);
    setBusy(true);
    setNeedConsent(false);
    try {
      const out = await apiFetch<TailorResp>('/api/ai/jd_tailor', {
        method: 'POST',
        headers: { 'Idempotency-Key': newIdempotencyKey() },
        body: JSON.stringify({
          ...(resumeId ? { resumeId } : {}),
          content,
          jd: jd.trim(),
          ...(company.trim() ? { company: company.trim() } : {}),
          ...(roleTitle.trim() ? { roleTitle: roleTitle.trim() } : {}),
        }),
      });
      setRes(out);
      setItems(out.suggestions);
      setSkillsLeft(out.recommendedSkills ?? []);
    } catch (err) {
      if (err instanceof ClientApiError && err.code === 'AI_CONSENT_REQUIRED') {
        setNeedConsent(true);
      } else if (err instanceof ClientApiError && (err.code === 'TAILORING_LOCKED' || err.status === 402)) {
        const det = err.details as { plans?: PlanCard[] } | undefined;
        setLockPlans(Array.isArray(det?.plans) ? det!.plans! : []);
        setError(err.message);
      } else {
        setError(err instanceof Error ? err.message : 'Tailoring could not run. Your resume is unchanged.');
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="rounded-lg border border-blue-200 bg-blue-50/60 p-4 dark:border-blue-900 dark:bg-blue-950/30">
        <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white"><Target className="h-4 w-4 text-[#1D4ED8]" /> Tailor to a job description — facts stay locked</h3>
        <p className="mt-1 text-xs leading-relaxed text-slate-700 dark:text-slate-300">
          Tailoring highlights the experience you already have using the employer’s own vocabulary where it’s genuinely true. It <strong>never</strong> adds skills you don’t have, changes dates, or invents employers. Every change is a diff you can Accept or Reject.
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <Label htmlFor="tailor-company">Company (optional)</Label>
          <Input id="tailor-company" value={company} onChange={(e) => { setCompany(e.target.value); persistJd(jd, e.target.value, roleTitle); }} placeholder="Target company" className="mt-1" />
        </div>
        <div>
          <Label htmlFor="tailor-role">Role title (optional)</Label>
          <Input id="tailor-role" value={roleTitle} onChange={(e) => { setRoleTitle(e.target.value); persistJd(jd, company, e.target.value); }} placeholder="Role you’re applying for" className="mt-1" />
        </div>
      </div>

      <div>
        <Label htmlFor="tailor-jd">Paste the job description (up to 8,000 characters)</Label>
        <Textarea
          id="tailor-jd"
          rows={8}
          maxLength={8000}
          value={jd}
          onChange={(e) => { setJd(e.target.value); persistJd(e.target.value); }}
          placeholder="Paste the real job description here. We keep it in your browser too, so going to AI consent never loses it."
          className="mt-1"
        />
        <p className="mt-1 text-right text-xs text-slate-500">{jd.length}/8000</p>
      </div>

      {error && !lockPlans?.length ? <Alert variant="danger">{error}</Alert> : null}

      {lockPlans !== null && !tailoringEntitled && lockPlans.length > 0 ? (
        <div className="rounded-lg border border-blue-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-900">
          <p className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white"><Lock className="h-4 w-4 text-[#1D4ED8]" /> Unlock full JD tailoring</p>
          <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">You can still run the free keyword &amp; readiness check below at no cost. Tailoring suggestions with diffs are included in these DB plans:</p>
          <div className="mt-3 space-y-2.5">
            {lockPlans.map((p) => (
              <div key={p.id} className="rounded-md border border-slate-200 p-3 text-xs dark:border-slate-700">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-slate-900 dark:text-white">{p.name}</span>
                  <span className="text-base font-bold text-[#1D4ED8]">{p.priceLabel}</span>
                </div>
                <ul className="mt-1 space-y-0.5 text-slate-600 dark:text-slate-300">{p.features.slice(0, 4).map((f, i) => <li key={i}>• {f}</li>)}</ul>
                <p className="mt-2 font-medium text-slate-700 dark:text-slate-200">{p.termsLine}</p>
              </div>
            ))}
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button asChild size="md" className="min-h-11">
              <Link href={`/pricing${resumeId ? `?resumeId=${encodeURIComponent(resumeId)}` : ''}`}>View plans &amp; unlock</Link>
            </Button>
            <Button type="button" variant="outline" size="md" className="min-h-11" disabled={busy || jd.trim().length < 30} onClick={runFreeMatch}>
              Run free keyword match instead
            </Button>
          </div>
        </div>
      ) : null}

      <div className="flex flex-wrap gap-2">
        <Button type="button" size="md" className="min-h-11" disabled={busy || jd.trim().length < 30} onClick={runTailor}>
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Target className="h-4 w-4" />}
          {busy ? 'Tailoring with your facts…' : 'Generate tailoring diffs'}
        </Button>
        <Button type="button" variant="outline" size="md" className="min-h-11" disabled={busy || jd.trim().length < 20} onClick={runFreeMatch}>
          Free keyword &amp; readiness check
        </Button>
      </div>

      {needConsent ? (
        <AiConsentCard onGranted={() => { void runTailor(); }} />
      ) : null}

      {freeAnalysis ? (
        <div className="rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-900">
          <div className="flex flex-col items-center gap-4 sm:flex-row sm:items-start">
            <ScoreRing score={freeAnalysis.score} label={freeAnalysis.label} size={120} />
            <div className="flex-1 text-xs">
              <p className="rounded bg-slate-100 p-2 font-medium text-slate-800 dark:bg-slate-800 dark:text-slate-100">{ATS_DISCLAIMER}</p>
              {freeAnalysis.missing.length > 0 ? (
                <div className="mt-2">
                  <p className="font-semibold text-slate-800 dark:text-slate-100">Job terms not found in your resume:</p>
                  <div className="mt-1 flex flex-wrap gap-1.5">
                    {freeAnalysis.missing.slice(0, 15).map((m) => <Badge key={m.keyword} variant={m.required ? 'warning' : 'neutral'}>{m.keyword}</Badge>)}
                  </div>
                </div>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}

      {res ? (
        <div className="space-y-3 text-xs text-slate-600 dark:text-slate-300">
          <p className="rounded-md bg-slate-100 p-2.5 dark:bg-slate-800">
            {res.mode === 'local_deterministic' ? <strong>Local server helper mode:</strong> : <strong>AI provider ({res.providerLabel}):</strong>} {res.creditsUsed} {res.pool} credit{res.creditsUsed === 1 ? '' : 's'} used ({res.creditsLeft} left). {res.warningMessage || ''}
          </p>
        </div>
      ) : null}

      {items.length > 0 ? (
        <div className="space-y-4">
          <p className="text-xs font-medium text-slate-600 dark:text-slate-300">Accept or reject each diff below. Clicking Reject leaves your resume untouched.</p>
          {items.map((s) => (
            <DiffCard
              key={s.id}
              title={s.title}
              fieldLabel={`${s.factIds.length} facts cited`}
              before={getEditableTargetText(content, s.targetId) ?? s.before}
              after={s.after}
              warnings={s.warnings}
              questions={s.questions}
              onAccept={async (finalText) => {
                onApply(s.targetId, finalText);
                setItems((prev) => prev.filter((x) => x.id !== s.id));
              }}
              onReject={() => setItems((prev) => prev.filter((x) => x.id !== s.id))}
            />
          ))}
        </div>
      ) : null}

      {skillsLeft.length > 0 ? (
        <div className="rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-900">
          <h4 className="flex items-center gap-1.5 text-sm font-semibold text-slate-900 dark:text-white"><HelpCircle className="h-4 w-4 text-[#1D4ED8]" /> Do you have this? (only added when you confirm)</h4>
          <p className="mt-1 text-xs text-slate-500">We found these terms in the job description, not in your resume. We never add them automatically.</p>
          <ul className="mt-3 space-y-2">
            {skillsLeft.map((sk) => (
              <li key={sk.skill} className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-slate-50 p-2.5 dark:bg-slate-800">
                <span className="text-xs font-medium text-slate-800 dark:text-slate-100">{sk.skill} — can you honestly discuss real work using this?</span>
                <div className="flex gap-2">
                  <Button type="button" size="sm" variant="success" className="min-h-11" onClick={() => { onConfirmSkill(sk.skill); setSkillsLeft((prev) => prev.filter((x) => x.skill !== sk.skill)); }}>Yes, add</Button>
                  <Button type="button" size="sm" variant="ghost" className="min-h-11" onClick={() => setSkillsLeft((prev) => prev.filter((x) => x.skill !== sk.skill))}>No / skip</Button>
                </div>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {res && items.length === 0 && !busy ? (
        <Alert variant="info">No pending tailoring cards — all reviewed suggestions were applied or rejected. Your resume stays in your control.</Alert>
      ) : null}
    </div>
  );
}
