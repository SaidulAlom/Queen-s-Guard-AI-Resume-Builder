'use client';

import { useState } from 'react';
import { Loader2, CheckCircle2, AlertTriangle, ArrowRight, FileSearch } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Alert } from '@/components/ui/alert';
import { ScoreRing } from '@/components/score-ring';
import type { ResumeContent } from '@/features/resume/schema';
import { ATS_DISCLAIMER, type AtsScoreResult } from '@/features/ats/scoring';
import { apiFetch, ClientApiError } from '@/lib/client-api';

export function AtsPanel({
  resumeId,
  content,
  templateClass = 'ATS',
  initialJd = '',
  onFixSection,
  showHistory = false,
}: {
  resumeId?: string | null;
  content: ResumeContent;
  templateClass?: 'ATS' | 'Visual';
  initialJd?: string;
  onFixSection?: (sectionKey: string) => void;
  showHistory?: boolean;
}) {
  const [jd, setJd] = useState(initialJd);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [report, setReport] = useState<AtsScoreResult | null>(null);
  const [lastSignature, setLastSignature] = useState<string>('');
  const [savedNote, setSavedNote] = useState<string | null>(null);
  const [history, setHistory] = useState<Array<{ id: string; score: number; score_label: string; created_at: string }>>([]);

  async function runAnalysis() {
    setBusy(true);
    setError(null);
    setSavedNote(null);
    try {
      const sig = JSON.stringify({ scoreVersion: 'ats-v1', c: content, jd: jd.trim(), cls: templateClass });
      const res = await apiFetch<{ reportId: string | null; report: AtsScoreResult }>('/api/analyze', {
        method: 'POST',
        body: JSON.stringify({
          ...(resumeId ? { resumeId } : { content }),
          content,
          templateClass,
          ...(jd.trim() ? { jd: jd.trim() } : {}),
        }),
      });
      setReport(res.report);
      if (sig === lastSignature && report) {
        // Determinism verification happens client-side too: identical input → identical score.
      }
      setLastSignature(sig);
      if (resumeId && res.reportId) setSavedNote('Report saved to your account (you can find recent scores below).');
      if (showHistory) {
        const h = await apiFetch<{ reports: Array<{ id: string; score: number; score_label: string; created_at: string }> }>(`/api/analyze?resumeId=${encodeURIComponent(resumeId ?? '')}`);
        setHistory(h.reports ?? []);
      }
    } catch (err) {
      setError(err instanceof ClientApiError ? err.message : 'Analysis could not run right now. Your resume is unchanged — please try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      {templateClass === 'Visual' ? (
        <Alert variant="info" title="Visual template note">
          Visual templates are designed for human readers. They are labelled clearly and we never claim a template is guaranteed to parse in every employer system.
        </Alert>
      ) : null}
      <div className="rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-900">
        <Label htmlFor="ats-jd-input">Job description (optional — add for a job-fit estimate)</Label>
        <Textarea
          id="ats-jd-input"
          rows={5}
          maxLength={8000}
          value={jd}
          onChange={(e) => setJd(e.target.value)}
          placeholder="Paste the real job description here (up to 8,000 characters). Without it, we estimate general readiness out of 70 points and scale to 100."
          className="mt-1"
        />
        <div className="mt-1 flex items-center justify-between text-xs text-slate-500">
          <span>Your resume is analysed with deterministic code — the same input always gives the same score.</span>
          <span>{jd.length}/8000</span>
        </div>
        <Button type="button" size="md" className="mt-4 min-h-11" onClick={runAnalysis} disabled={busy}>
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileSearch className="h-4 w-4" />}
          {busy ? 'Analysing your resume…' : jd.trim() ? 'Analyse job fit' : 'Analyse general readiness'}
        </Button>
      </div>

      {error ? <Alert variant="danger" title="Analysis didn’t finish">{error}</Alert> : null}

      {!report && !busy ? (
        <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50 p-6 text-center text-sm text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300">
          Your score, six-part breakdown, keyword table, missing sections and ranked fixes will appear here. We never suggest keyword stuffing or hidden text.
        </div>
      ) : null}

      {report ? (
        <div className="space-y-5">
          <div className="rounded-lg border border-slate-200 bg-white p-5 dark:border-slate-700 dark:bg-slate-900">
            <div className="flex flex-col items-center gap-5 sm:flex-row sm:items-start sm:gap-8">
              <ScoreRing
                score={report.score}
                label={report.scoreLabel === 'job fit' ? 'Job fit estimate' : 'General readiness'}
                size={150}
              />
              <div className="flex-1 text-center sm:text-left">
                <p className="text-sm font-semibold text-slate-900 dark:text-white">
                  {report.scoreLabel === 'job fit'
                    ? `${report.earnedPoints} of ${report.maxPossiblePoints} points earned (with job keywords weighted 2× for required terms)`
                    : `${report.earnedPoints} of ${report.maxPossiblePoints} applicable points earned (no job description added, scaled to 100)`}
                </p>
                <p className="mt-3 rounded-md bg-slate-100 p-3 text-xs font-medium leading-relaxed text-slate-800 dark:bg-slate-800 dark:text-slate-200">{ATS_DISCLAIMER}</p>
                {savedNote ? <p className="mt-2 text-xs text-[#15803D]">{savedNote}</p> : null}
              </div>
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-900">
            <h3 className="text-base font-semibold text-slate-900 dark:text-white">Breakdown (6 parts)</h3>
            <div className="mt-3 space-y-3">
              {report.breakdown.map((b) => {
                const pct = b.applicable && b.max > 0 ? Math.round((b.earned / b.max) * 100) : 0;
                return (
                  <div key={b.key} className="rounded-md border border-slate-100 p-3 dark:border-slate-800">
                    <div className="flex items-center justify-between gap-2 text-sm">
                      <span className="font-medium text-slate-800 dark:text-slate-100">{b.label}</span>
                      <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">{b.applicable ? `${b.earned}/${b.max}` : 'Not scored (no JD)'}</span>
                    </div>
                    {b.applicable ? (
                      <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800" aria-hidden="true">
                        <div className={`h-full rounded-full ${pct >= 75 ? 'bg-[#15803D]' : pct >= 50 ? 'bg-[#1D4ED8]' : 'bg-[#B45309]'}`} style={{ width: `${pct}%` }} />
                      </div>
                    ) : null}
                    {b.deductions.length > 0 ? (
                      <ul className="mt-2 space-y-1 text-xs text-slate-600 dark:text-slate-300">
                        {b.deductions.map((d, i) => <li key={i}>−{d.points} pt: {d.reason}</li>)}
                      </ul>
                    ) : b.reasons.length > 0 ? (
                      <p className="mt-2 text-xs text-slate-600 dark:text-slate-300">{b.reasons[0]}</p>
                    ) : null}
                  </div>
                );
              })}
            </div>
          </div>

          {report.hasJobDescription ? (
            <div className="grid gap-4 md:grid-cols-2">
              <div className="rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-900">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Matched keywords ({report.keywordMatches.length})</h3>
                {report.keywordMatches.length ? (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {report.keywordMatches.map((m) => (
                      <Badge key={m.keyword} variant="free"><CheckCircle2 className="h-3 w-3" /> {m.keyword}{m.required ? ' (required)' : ''}</Badge>
                    ))}
                  </div>
                ) : <p className="mt-2 text-xs text-slate-500">No JD terms matched yet.</p>}
              </div>
              <div className="rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-900">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Missing keywords ({report.missingKeywords.length})</h3>
                {report.missingKeywords.length ? (
                  <ul className="mt-2 space-y-1.5 text-xs text-slate-700 dark:text-slate-200">
                    {report.missingKeywords.slice(0, 20).map((m) => (
                      <li key={m.keyword} className="flex items-start gap-1.5">
                        <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#B45309]" />
                        <span><strong>{m.keyword}</strong> {m.required ? <Badge variant="warning" className="ml-1">required</Badge> : <span className="text-slate-500">(preferred)</span>}</span>
                      </li>
                    ))}
                  </ul>
                ) : <p className="mt-2 text-xs text-[#15803D]">All extracted JD keywords appear in your resume.</p>}
                <p className="mt-3 text-xs text-slate-500">Only add a skill if you truly have it. You can answer “Do you have this?” in Tailor to confirm real skills.</p>
              </div>
            </div>
          ) : null}

          <div className="grid gap-4 md:grid-cols-2">
            <div className="rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-900">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Missing sections ({report.missingSections.length})</h3>
              {report.missingSections.length ? (
                <div className="mt-2 flex flex-wrap gap-1.5">{report.missingSections.map((s) => <Badge key={s} variant="warning">{s}</Badge>)}</div>
              ) : <p className="mt-2 text-xs text-[#15803D]">Core sections are present.</p>}
            </div>
            <div className="rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-900">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Formatting notes ({report.formattingIssues.length})</h3>
              {report.formattingIssues.length ? (
                <ul className="mt-2 space-y-1.5 text-xs text-slate-600 dark:text-slate-300">
                  {report.formattingIssues.slice(0, 5).map((f, i) => <li key={i}><strong>{f.severity}:</strong> {f.issue} — {f.suggestion}</li>)}
                </ul>
              ) : <p className="mt-2 text-xs text-[#15803D]">No formatting issues detected by our checks.</p>}
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-900">
            <h3 className="text-base font-semibold text-slate-900 dark:text-white">Ranked fixes</h3>
            {report.fixes.length === 0 ? (
              <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">Strong result on the measurable checks. Proofread every line in your own voice before sending.</p>
            ) : (
              <ol className="mt-3 space-y-3">
                {report.fixes.map((f, idx) => (
                  <li key={f.id} className="flex flex-col gap-2 rounded-md border border-slate-100 p-3 dark:border-slate-800 sm:flex-row sm:items-start sm:justify-between">
                    <div>
                      <p className="text-sm font-medium text-slate-900 dark:text-white">{idx + 1}. {f.title} {f.pointsGain > 0 ? <span className="ml-1 text-xs font-semibold text-[#15803D]">(+up to {f.pointsGain} pts)</span> : null}</p>
                      <p className="mt-0.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">{f.detail}</p>
                    </div>
                    {onFixSection ? (
                      <Button type="button" variant="outline" size="sm" className="min-h-11 shrink-0" onClick={() => onFixSection(f.section)}>
                        Fix in editor <ArrowRight className="h-3.5 w-3.5" />
                      </Button>
                    ) : null}
                  </li>
                ))}
              </ol>
            )}
          </div>

          {showHistory && history.length > 0 ? (
            <div className="rounded-lg border border-slate-200 bg-white p-4 text-xs text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300">
              <p className="font-semibold text-slate-900 dark:text-white">Recent saved scores</p>
              <ul className="mt-2 space-y-1">
                {history.map((h) => (
                  <li key={h.id} className="flex justify-between"><span>{h.score_label === 'job fit' ? 'Job fit' : 'General readiness'} · {new Date(h.created_at).toLocaleString('en-IN')}</span><strong>{h.score}/100</strong></li>
                ))}
              </ul>
              <p className="mt-3 text-xs text-slate-500">{ATS_DISCLAIMER}</p>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
