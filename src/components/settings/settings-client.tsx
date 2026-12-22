'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Download, Loader2, ShieldCheck, Trash2, XCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Alert } from '@/components/ui/alert';
import { apiFetch } from '@/lib/client-api';
import { AiConsentCard } from '@/components/ai/ai-consent-card';
import { GuestUpgradeCard } from '@/components/auth/guest-upgrade';
import { POLICY_VERSION } from '@/lib/legal';

export function SettingsClient({
  user, initialProfile, deletionPending, scheduledDeletionAt, aiStatus,
}: {
  user: { id: string; email: string | null; isAnonymous: boolean };
  initialProfile: { name: string; marketing_opt_in: boolean; ai_provider_preference: 'gemini' | 'openai' | 'anthropic'; age_confirmed: boolean };
  deletionPending: boolean;
  scheduledDeletionAt: string | null;
  aiStatus: {
    liveProviderConnected: boolean;
    providerLabel: string;
    providers: Array<'gemini' | 'openai' | 'anthropic'>;
    defaultProvider: 'gemini' | 'openai' | 'anthropic';
    consentedProviders: Array<'gemini' | 'openai' | 'anthropic'>;
  };
}) {
  const router = useRouter();
  const [name, setName] = useState(initialProfile.name);
  const [marketing, setMarketing] = useState(initialProfile.marketing_opt_in);
  const [providerPref, setProviderPref] = useState(initialProfile.ai_provider_preference);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const [exportPass, setExportPass] = useState('');
  const [delPass, setDelPass] = useState('');
  const [delConfirm, setDelConfirm] = useState('');
  const [consentProvs, setConsentProvs] = useState<Array<'gemini' | 'openai' | 'anthropic'>>(aiStatus.consentedProviders);

  async function saveProfile() {
    setBusy('profile');
    setErr(null);
    setMsg(null);
    try {
      await apiFetch('/api/profile', {
        method: 'PATCH',
        body: JSON.stringify({ name, marketing_opt_in: marketing, ai_provider_preference: providerPref }),
      });
      setMsg('Profile saved.');
      router.refresh();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Save failed.');
    } finally {
      setBusy(null);
    }
  }

  async function withdrawConsent(p: 'gemini' | 'openai' | 'anthropic' | 'all') {
    setBusy('withdraw');
    setErr(null);
    setMsg(null);
    try {
      if (p === 'all') {
        for (const prov of ['gemini', 'openai', 'anthropic'] as const) {
          await apiFetch('/api/consents', { method: 'POST', body: JSON.stringify({ action: 'withdraw', purpose: 'ai_processing', provider: prov, metadata: { policyVersion: POLICY_VERSION } }) });
        }
      } else {
        await apiFetch('/api/consents', { method: 'POST', body: JSON.stringify({ action: 'withdraw', purpose: 'ai_processing', provider: p, metadata: { policyVersion: POLICY_VERSION } }) });
      }
      setConsentProvs(p === 'all' ? [] : consentProvs.filter((x) => x !== p));
      setMsg('AI provider consent withdrawn. Manual editing, local storage, deterministic ATS checks and eligible PDF exports continue to work normally.');
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Withdraw failed.');
    } finally {
      setBusy(null);
    }
  }

  async function downloadArchive() {
    setBusy('export');
    setErr(null);
    setMsg(null);
    try {
      const res = await fetch('/api/account/export', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ password: exportPass || null }),
      });
      if (!res.ok) {
        const j = (await res.json().catch(() => ({}))) as { error?: { message?: string } };
        throw new Error(j.error?.message || 'Data export needs a recent sign-in or your account password.');
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `queensguard-my-data-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setMsg('Your complete data archive (.json) has been downloaded to this device.');
      setExportPass('');
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Export failed.');
    } finally {
      setBusy(null);
    }
  }

  async function scheduleDeletion() {
    setBusy('delete');
    setErr(null);
    setMsg(null);
    try {
      await apiFetch('/api/account', {
        method: 'DELETE',
        body: JSON.stringify({ password: delPass || null, confirmation: 'DELETE' }),
      });
      setDelConfirm('');
      setDelPass('');
      setMsg('Account deletion scheduled in 7 days. You can cancel anytime on this page before then.');
      router.refresh();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Deletion scheduling failed.');
    } finally {
      setBusy(null);
    }
  }

  async function cancelDeletion() {
    setBusy('undoDelete');
    setErr(null);
    try {
      await apiFetch('/api/account', { method: 'POST', body: JSON.stringify({ action: 'cancel_deletion' }) });
      setMsg('Deletion cancelled — welcome back! Your account and resumes are untouched.');
      router.refresh();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not cancel deletion.');
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-6">
      {err ? <Alert variant="danger">{err}</Alert> : null}
      {msg ? <Alert variant="success">{msg}</Alert> : null}

      {(deletionPending || scheduledDeletionAt) ? (
        <Card className="border-red-200 dark:border-red-900">
          <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4">
            <p className="text-sm font-medium">Deletion pending until {scheduledDeletionAt ? new Date(scheduledDeletionAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }) : 'soon'}.</p>
            <Button onClick={() => void cancelDeletion()} disabled={busy === 'undoDelete'} className="min-h-11">
              {busy === 'undoDelete' ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <XCircle className="mr-2 h-4 w-4" />} Cancel deletion &amp; keep my account
            </Button>
          </CardContent>
        </Card>
      ) : null}

      {user.isAnonymous ? (
        <div className="space-y-2">
          <Alert variant="info">You are using an anonymous guest session. Guest data is automatically deleted after 30 days. Convert to a free account below to keep all resumes and get 15 total lifetime free light credits (your 5 guest credits are topped up by 10 — never wiped).</Alert>
          <GuestUpgradeCard />
        </div>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader><CardTitle>Profile &amp; marketing preferences</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            <div>
              <Label htmlFor="profile-name">Full name</Label>
              <Input id="profile-name" className="mt-1" value={name} onChange={(e) => setName(e.target.value)} maxLength={100} />
            </div>
            <div>
              <Label htmlFor="profile-email">Email address</Label>
              <Input id="profile-email" className="mt-1" value={user.email || 'Anonymous guest (no email attached)'} readOnly disabled />
            </div>
            <div>
              <Label htmlFor="profile-provider">Preferred AI provider (when you consent)</Label>
              <Select id="profile-provider" className="mt-1" value={providerPref} onChange={(e) => setProviderPref(e.target.value as typeof providerPref)}>
                <option value="gemini">Google Gemini</option>
                <option value="openai">OpenAI</option>
                <option value="anthropic">Anthropic Claude</option>
              </Select>
            </div>
            <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm">
              <input type="checkbox" checked={marketing} onChange={(e) => setMarketing(e.target.checked)} className="h-4 w-4 accent-blue-700" />
              Send me occasional resume tips and product updates (optional, separate from AI consent — unsubscribe anytime).
            </label>
            <Button onClick={() => void saveProfile()} disabled={busy === 'profile'} className="min-h-11">
              {busy === 'profile' ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null} Save profile
            </Button>
            <p className="text-xs text-slate-500">Password reset and email verification are handled via secure email links on our sign-in pages. {user.email ? <Link href="/forgot-password" className="underline">Request password reset</Link> : null}</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle className="flex items-center gap-2"><ShieldCheck className="h-5 w-5 text-[#1D4ED8]" /> AI consent &amp; provider</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            <div className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              <p><strong>Live AI provider connected on this server:</strong> {aiStatus.liveProviderConnected ? `Yes (${aiStatus.providerLabel})` : 'No — external AI API keys are not set; AI tasks use the clearly labelled deterministic local builder where allowed.'}</p>
              <p className="mt-1">Giving consent authorises sending only the minimal text fields for the task (we strip phone, email and address where not needed). Withdrawing stops all AI tasks for that provider until you consent again. Consent records are versioned and auditable.</p>
            </div>
            <div className="flex flex-wrap gap-2 text-xs">
              {(['gemini', 'openai', 'anthropic'] as const).map((p) => (
                <span key={p} className={`rounded-full px-2.5 py-1 ${consentProvs.includes(p) ? 'bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-100' : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'}`}>
                  {p === 'gemini' ? 'Google Gemini' : p === 'openai' ? 'OpenAI' : 'Anthropic'}: {consentProvs.includes(p) ? 'consented' : 'not consented'}
                </span>
              ))}
            </div>
            <AiConsentCard provider={providerPref} liveProviderConnected={aiStatus.liveProviderConnected} compact onGranted={(prov) => setConsentProvs((prev) => [...new Set([...prev, prov])])} />
            <div className="flex flex-wrap gap-2 pt-2">
              <Button variant="outline" size="sm" className="min-h-11" onClick={() => void withdrawConsent('all')} disabled={busy === 'withdraw'}>Withdraw all AI consents</Button>
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader><CardTitle className="flex items-center gap-2"><Download className="h-5 w-5" /> Export my data (DPDP right to access)</CardTitle></CardHeader>
          <CardContent className="space-y-3 text-sm">
            <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">Downloads a machine-readable JSON copy of your profile, resumes (full content &amp; designs), cover letters, consents, credit ledger, and order/invoice records. Requires your password OR a sign-in performed in the last 10 minutes.</p>
            <div>
              <Label htmlFor="export-password">Password (leave blank if signed in within last 10 min)</Label>
              <Input id="export-password" type="password" autoComplete="current-password" className="mt-1" value={exportPass} onChange={(e) => setExportPass(e.target.value)} />
            </div>
            <Button onClick={() => void downloadArchive()} disabled={busy === 'export'} className="min-h-11">
              {busy === 'export' ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Download className="mr-2 h-4 w-4" />} Download my data
            </Button>
            {user.isAnonymous ? <p className="text-xs text-slate-500">Guest session signed in recently qualifies for instant export.</p> : null}
          </CardContent>
        </Card>

        <Card className="border-red-200 dark:border-red-900">
          <CardHeader><CardTitle className="flex items-center gap-2 text-red-700 dark:text-red-300"><Trash2 className="h-5 w-5" /> Delete my account</CardTitle></CardHeader>
          <CardContent className="space-y-3 text-sm">
            <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">We schedule permanent deletion in <strong>7 days</strong> and give you a 7-day undo button right here on this page. After 7 days, your login, resumes, versions, cover letters, uploads, facts and credits are permanently purged from live tables. Payment/invoice rows required by Indian tax law are kept only as long as tax law requires (with buyer name minimised) and raw files are removed from storage.</p>
            {!user.isAnonymous ? (
              <>
                <div>
                  <Label htmlFor="del-password">Confirm your password (or sign in again within 10 min)</Label>
                  <Input id="del-password" type="password" autoComplete="current-password" className="mt-1" value={delPass} onChange={(e) => setDelPass(e.target.value)} />
                </div>
                <div>
                  <Label htmlFor="del-confirm">Type DELETE to confirm</Label>
                  <Input id="del-confirm" className="mt-1" value={delConfirm} onChange={(e) => setDelConfirm(e.target.value)} placeholder="DELETE" />
                </div>
                <Button variant="destructive" onClick={() => void scheduleDeletion()} disabled={delConfirm !== 'DELETE' || busy === 'delete'} className="min-h-11">
                  {busy === 'delete' ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null} Schedule deletion (7-day undo)
                </Button>
              </>
            ) : (
              <p className="text-xs text-slate-500">Guest accounts expire automatically after 30 days of creation. To delete your guest session immediately from this browser, clear site data or contact support with your session reference.</p>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
