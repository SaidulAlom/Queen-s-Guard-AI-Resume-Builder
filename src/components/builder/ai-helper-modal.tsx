'use client';

import { useState } from 'react';
import { Sparkles, Loader2 } from 'lucide-react';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { DiffCard } from '@/components/diff-card';
import { AiConsentCard } from '@/components/ai/ai-consent-card';
import type { ResumeContent } from '@/features/resume/schema';
import { getEditableTargetText } from '@/features/resume/facts';
import { apiFetch, ClientApiError, newIdempotencyKey } from '@/lib/client-api';

interface AiTaskResp {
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
  usedOriginal: boolean;
}

export interface AiModalRequest {
  task: 'summary' | 'bullets' | 'grammar' | 'rewrite';
  fieldId?: string | null;
  instruction?: string | null;
}

export function AiHelperModal({
  open,
  onOpenChange,
  request,
  content,
  resumeId,
  taskCostLabel,
  onApply,
  onConfirmSkill,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  request: AiModalRequest;
  content: ResumeContent;
  resumeId: string | null;
  taskCostLabel?: string;
  onApply: (targetId: string, suggestedText: string) => void;
  onConfirmSkill?: (skill: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [needConsent, setNeedConsent] = useState(false);
  const [consentProvider, setConsentProvider] = useState<'gemini' | 'openai' | 'anthropic'>('gemini');
  const [result, setResult] = useState<AiTaskResp | null>(null);
  const [items, setItems] = useState<AiTaskResp['suggestions']>([]);
  const [skillsLeft, setSkillsLeft] = useState<AiTaskResp['recommendedSkills']>([]);

  const beforeText = (request.fieldId ? getEditableTargetText(content, request.fieldId) : content.summary) ?? '';
  const targetLabel = request.fieldId ? 'Selected bullet' : 'Professional summary';

  async function runTask() {
    setBusy(true);
    setError(null);
    setNeedConsent(false);
    try {
      const res = await apiFetch<AiTaskResp>(`/api/ai/${request.task}`, {
        method: 'POST',
        headers: { 'Idempotency-Key': newIdempotencyKey() },
        body: JSON.stringify({
          ...(resumeId ? { resumeId } : {}),
          content,
          ...(request.fieldId ? { fieldId: request.fieldId } : {}),
          ...(request.instruction ? { instruction: request.instruction } : {}),
        }),
      });
      setResult(res);
      setItems(res.suggestions);
      setSkillsLeft(res.recommendedSkills ?? []);
    } catch (err) {
      if (err instanceof ClientApiError && err.code === 'AI_CONSENT_REQUIRED') {
        const det = err.details as { provider?: 'gemini' | 'openai' | 'anthropic' } | undefined;
        if (det?.provider) setConsentProvider(det.provider);
        setNeedConsent(true);
      } else {
        setError(err instanceof Error ? err.message : 'AI suggestions could not be generated. Manual editing still works.');
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title="AI writing suggestions (diff review)"
        description={`Drafting help for ${targetLabel}. Nothing is ever overwritten silently — review each suggestion and click Accept to apply it.`}
        className="max-w-4xl"
      >
        <div className="space-y-4">
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-slate-700 dark:bg-slate-800/50">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Current text in your resume</p>
            <p className="mt-1 text-sm text-slate-800 dark:text-slate-100">{beforeText.trim() || '(Empty right now — AI will ask what is true if facts are thin)'}</p>
          </div>

          {error ? <Alert variant="danger" title="Suggestion request stopped">{error}</Alert> : null}

          {needConsent ? (
            <div>
              <p className="mb-3 text-sm text-slate-700 dark:text-slate-200">Before AI runs, please review the one-time AI consent for your account. After you click allow, your suggestions run automatically.</p>
              <AiConsentCard
                provider={consentProvider}
                liveProviderConnected={false}
                compact={false}
                onGranted={() => { void runTask(); }}
              />
            </div>
          ) : null}

          {!needConsent && items.length === 0 && !result ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-dashed border-slate-300 p-4 dark:border-slate-700">
              <div className="text-xs text-slate-600 dark:text-slate-300">
                <p>Every bullet suggestion cites the fact IDs it used, and our server checks that no new numbers, employers, degrees or certificates were invented.</p>
                <p className="mt-1 font-medium text-slate-800 dark:text-slate-100">Cost: {taskCostLabel || 'checked against your credit pool'}.</p>
              </div>
              <Button type="button" size="md" className="min-h-11" disabled={busy} onClick={runTask}>
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
                {busy ? 'Drafting grounded options…' : 'Generate suggestions'}
              </Button>
            </div>
          ) : null}

          {result && result.mode === 'local_deterministic' ? (
            <Alert variant="info">
              <p><strong>Transparent local helper mode:</strong> No live Gemini/OpenAI/Anthropic API key is connected on this deployment right now, so suggestions use a local server-side helper that only rearranges your own words. {result.creditsUsed} {result.pool} credit{result.creditsUsed === 1 ? '' : 's'} used ({result.creditsLeft} left in this pool).</p>
            </Alert>
          ) : null}
          {result?.warningMessage ? <Alert variant="warning">{result.warningMessage}</Alert> : null}
          {result && result.questions.length > 0 ? (
            <Alert variant="info" title="Questions for you (so we never invent numbers)">
              <ul className="list-disc pl-5">{result.questions.map((q, i) => <li key={i}>{q}</li>)}</ul>
            </Alert>
          ) : null}

          {items.length > 0 ? (
            <div className="space-y-4">
              {items.map((s) => (
                <div key={s.id}>
                  <DiffCard
                    title={s.title || targetLabel}
                    fieldLabel={`${s.factIds.length} fact${s.factIds.length === 1 ? '' : 's'} cited`}
                    before={beforeText || s.before || '—'}
                    after={s.after}
                    warnings={s.warnings}
                    questions={s.questions}
                    onAccept={async (finalText) => {
                      onApply(s.targetId, finalText);
                      setItems((prev) => prev.filter((x) => x.id !== s.id));
                    }}
                    onReject={() => setItems((prev) => prev.filter((x) => x.id !== s.id))}
                  />
                </div>
              ))}
            </div>
          ) : result && !result.usedOriginal ? (
            <div className="rounded-md bg-slate-50 p-3 text-sm text-slate-600 dark:bg-slate-800 dark:text-slate-300">
              <Badge variant="neutral">Resume unchanged</Badge>
              <p className="mt-2">No further suggestions pending. Close this window or generate again.</p>
              <Button type="button" variant="outline" size="sm" className="mt-3 min-h-11" onClick={runTask} disabled={busy}>Generate again</Button>
            </div>
          ) : null}

          {skillsLeft.length > 0 ? (
            <div className="rounded-lg border border-blue-200 bg-blue-50/50 p-3 dark:border-blue-900 dark:bg-blue-950/20">
              <h4 className="text-sm font-semibold text-slate-900 dark:text-white">Do you have this?</h4>
              <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">These skills came up in your request — we ONLY add a skill if you click confirm.</p>
              <ul className="mt-2 space-y-2">
                {skillsLeft.map((sk) => (
                  <li key={sk.skill} className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-white p-2.5 dark:bg-slate-900">
                    <span className="text-xs text-slate-700 dark:text-slate-200">{sk.question}</span>
                    <div className="flex gap-2">
                      {onConfirmSkill ? (
                        <Button type="button" size="sm" variant="success" className="min-h-11" onClick={() => { onConfirmSkill(sk.skill); setSkillsLeft((prev) => prev.filter((x) => x.skill !== sk.skill)); }}>
                          Yes, add {sk.skill}
                        </Button>
                      ) : null}
                      <Button type="button" size="sm" variant="ghost" className="min-h-11" onClick={() => setSkillsLeft((prev) => prev.filter((x) => x.skill !== sk.skill))}>Dismiss</Button>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      </DialogContent>
    </Dialog>
  );
}
