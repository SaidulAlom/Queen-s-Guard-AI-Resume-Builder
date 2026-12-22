'use client';

import { useState } from 'react';
import { ShieldCheck, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Alert } from '@/components/ui/alert';
import { apiFetch } from '@/lib/client-api';
import { AI_CONSENT_PROVIDER_DETAILS, POLICY_VERSION } from '@/lib/legal';

export interface AiStatusSummary {
  liveProviderConnected: boolean;
  providerLabel: string;
  providerNote: string;
  defaultProvider: 'gemini' | 'openai' | 'anthropic';
  consentedProviders: Array<'gemini' | 'openai' | 'anthropic'>;
}

export function AiConsentCard({
  provider: initialProvider = 'gemini',
  liveProviderConnected = false,
  dataItems = [
    'The specific summary or bullet text you ask us to improve',
    'Relevant facts from your resume (employers, job titles, dates, degrees and skills you typed or confirmed)',
    'If tailoring: the job description text you paste (up to 8,000 characters)',
  ],
  purpose = 'Drafting wording suggestions strictly from your own facts (never inventing experience, titles, numbers, degrees or certificates).',
  onGranted,
  compact = false,
}: {
  provider?: 'gemini' | 'openai' | 'anthropic';
  liveProviderConnected?: boolean;
  dataItems?: string[];
  purpose?: string;
  onGranted?: (provider: 'gemini' | 'openai' | 'anthropic') => void;
  compact?: boolean;
}) {
  const [provider, setProvider] = useState<'gemini' | 'openai' | 'anthropic'>(initialProvider);
  const [checked, setChecked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const info = AI_CONSENT_PROVIDER_DETAILS[provider];

  async function grant() {
    setBusy(true);
    setError(null);
    try {
      await apiFetch('/api/consents', {
        method: 'POST',
        body: JSON.stringify({
          action: 'grant',
          purpose: 'ai_processing',
          provider,
          metadata: { policyVersion: POLICY_VERSION, liveProviderConnected, scope: 'selected_resume_facts_and_jd' },
        }),
      });
      await apiFetch('/api/profile', {
        method: 'PATCH',
        body: JSON.stringify({ ai_provider_preference: provider }),
      });
      onGranted?.(provider);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save your consent right now.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={`rounded-lg border border-blue-200 bg-blue-50/60 dark:border-blue-900 dark:bg-blue-950/30 ${compact ? 'p-3.5' : 'p-5'}`}>
      <div className="flex items-start gap-2.5">
        <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-[#1D4ED8]" />
        <div>
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Your choice before AI is used ({info.label})</h3>
          <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">This permission is only for AI drafting — it is separate from marketing emails, which are always optional.</p>
        </div>
      </div>

      {!compact ? (
        <div className="mt-4">
          <label htmlFor="ai-consent-provider-select" className="block text-xs font-medium text-slate-800 dark:text-slate-200">Choose AI provider</label>
          <select
            id="ai-consent-provider-select"
            value={provider}
            onChange={(e) => setProvider(e.target.value as 'gemini' | 'openai' | 'anthropic')}
            className="mt-1 min-h-11 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-900 dark:border-slate-600 dark:bg-slate-900 dark:text-white"
          >
            <option value="gemini">Google Gemini</option>
            <option value="openai">OpenAI</option>
            <option value="anthropic">Anthropic</option>
          </select>
        </div>
      ) : null}

      <div className="mt-3 space-y-2 text-xs leading-relaxed text-slate-700 dark:text-slate-300">
        <p><strong>Provider:</strong> {liveProviderConnected ? info.label : `${info.label} selected — external key not connected right now (local server-side helper active; no resume text is sent to ${info.label} while unconfigured)`}</p>
        <div>
          <p className="font-semibold text-slate-800 dark:text-slate-100">Exact data used/sent:</p>
          <ul className="mt-1 list-disc space-y-1 pl-5">
            {dataItems.map((d, i) => <li key={i}>{d}</li>)}
            <li>We remove email addresses and phone numbers from AI prompts unless a task truly needs contact details.</li>
          </ul>
        </div>
        <p><strong>Purpose:</strong> {purpose}</p>
        <p><strong>Where processing happens:</strong> {liveProviderConnected ? info.regionNote : `In local helper mode, processing runs on our server. If you later switch to a connected ${info.label} account, ${info.regionNote}`}</p>
      </div>

      {error ? <Alert variant="danger" className="mt-3">{error}</Alert> : null}

      <label className="mt-4 flex cursor-pointer items-start gap-3 rounded-md bg-white/80 p-3 text-xs leading-relaxed text-slate-900 dark:bg-slate-900/80 dark:text-white">
        <input type="checkbox" checked={checked} onChange={(e) => setChecked(e.target.checked)} className="mt-0.5 h-4 w-4 accent-blue-700" />
        <span>I understand and give permission for this specific data to be processed for AI drafting suggestions by {info.label} as described above.</span>
      </label>

      <Button type="button" size="md" className="mt-3 min-h-11" disabled={!checked || busy} onClick={grant}>
        {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null} Allow AI drafting for my account
      </Button>
    </div>
  );
}
