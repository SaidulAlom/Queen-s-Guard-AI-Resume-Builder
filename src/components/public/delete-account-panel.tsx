'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { AlertTriangle, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Alert } from '@/components/ui/alert';
import { getBrowserSupabase } from '@/lib/supabase/browser';
import { apiFetch } from '@/lib/client-api';

export function DeleteAccountPanel() {
  const [state, setState] = useState<'loading' | 'anon' | 'guest' | 'user'>('loading');
  const [status, setStatus] = useState<'active' | 'deletion_pending' | string>('active');
  const [scheduled, setScheduled] = useState<string | null>(null);
  const [password, setPassword] = useState('');
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  async function loadProfile() {
    try {
      const sb = getBrowserSupabase();
      const { data } = await sb.auth.getUser();
      if (!data.user) {
        setState('anon');
        return;
      }
      if (data.user.is_anonymous) {
        setState('guest');
      } else {
        setState('user');
      }
      const r = await fetch('/api/account/status', { credentials: 'same-origin' });
      if (r.ok) {
        const j = await r.json();
        const p = j.data?.profile ?? j.profile;
        if (p?.status) setStatus(String(p.status));
        if (p?.scheduled_deletion_at) setScheduled(String(p.scheduled_deletion_at));
      }
    } catch {
      setState('anon');
    }
  }

  useEffect(() => {
    const t = setTimeout(() => { void loadProfile(); }, 0);
    return () => clearTimeout(t);
  }, []);

  async function requestDeletion() {
    setBusy(true);
    setErr(null);
    setMsg(null);
    try {
      await apiFetch('/api/account', {
        method: 'DELETE',
        body: JSON.stringify({ confirmation: 'DELETE', ...(password ? { password } : {}) }),
      });
      setMsg('Account marked for deletion (status: deletion_pending). You have a 7-day undo window — cancel anytime before then by signing back in and clicking “Cancel deletion” below. Remember to sign out; your account will be permanently purged after the 7-day window.');
      await loadProfile();
      setPassword('');
      setTyped('');
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not request deletion.');
    } finally {
      setBusy(false);
    }
  }

  async function cancelDeletion() {
    setBusy(true);
    setErr(null);
    setMsg(null);
    try {
      await apiFetch('/api/account', { method: 'POST', body: JSON.stringify({ action: 'cancel_deletion' }) });
      setMsg('Pending deletion cancelled — your account and resumes are active again.');
      await loadProfile();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not cancel deletion.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <CardHeader><CardTitle className="text-lg">Delete your account right here</CardTitle></CardHeader>
      <CardContent className="space-y-4 text-sm">
        {err ? <Alert variant="danger">{err}</Alert> : null}
        {msg ? <Alert variant="success">{msg}</Alert> : null}

        {state === 'loading' ? <p className="text-slate-500">Checking sign-in status…</p> : null}

        {state === 'anon' ? (
          <div className="space-y-3">
            <p>To permanently delete a saved account you must be signed in (so someone else on the internet cannot delete your resumes!). You will also need your password (or a sign-in within the last 10 minutes).</p>
            <div className="flex flex-wrap gap-2">
              <Button asChild className="min-h-11"><Link href="/login?next=/delete-account">Sign in to delete account</Link></Button>
              <Button asChild variant="outline" className="min-h-11"><Link href="/forgot-password">Forgot password? Reset it first</Link></Button>
            </div>
          </div>
        ) : null}

        {state === 'guest' ? (
          <Alert variant="info" title="You are in a temporary guest session">
            Guest sessions expire automatically after 30 days and their data is purged by retention jobs. Guest sessions have no password — you can let the session expire, or create a free email account via Upgrade (Settings or Dashboard → GuestUpgradeCard) and then delete that account with password confirmation. To delete your guest session right away from this device, signing out removes its session cookie; if you would like server-side immediate removal, write to us from <Link href="/contact?category=privacy" className="underline font-semibold">Contact → Privacy</Link> with your session’s user ID if known.
          </Alert>
        ) : null}

        {state === 'user' ? (
          <>
            {status === 'deletion_pending' ? (
              <Alert variant="warning" title="Deletion already scheduled">
                Your account is currently in the 7-day deletion window{scheduled ? ` (scheduled purge around ${new Date(scheduled).toLocaleString('en-IN')})` : ''}. Marketing emails are paused. Want to keep your resumes and account?
                <div className="mt-3"><Button variant="outline" onClick={() => void cancelDeletion()} disabled={busy}>{busy ? 'Working…' : 'Cancel deletion and keep my account'}</Button></div>
              </Alert>
            ) : (
              <div className="space-y-3 rounded-xl border border-red-200 bg-red-50/50 p-4 dark:border-red-900 dark:bg-red-950/20">
                <p className="flex items-center gap-2 font-semibold text-red-900 dark:text-red-200"><AlertTriangle className="h-4 w-4" /> Permanent deletion after 7 days</p>
                <p className="text-xs leading-relaxed text-red-900/90 dark:text-red-200/90">Clicking Confirm below schedules deletion of your account, resumes, cover letters, versions, entitlements and credits. You can cancel during the next 7 days. After that purge runs, we cannot restore your files.</p>
                <div>
                  <Label htmlFor="del-pass" className="text-xs">Account password (required if you have not signed in within the last 10 minutes)</Label>
                  <Input id="del-pass" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" className="mt-1 max-w-xs" />
                </div>
                <div>
                  <Label htmlFor="del-confirm" className="text-xs">Type DELETE (capital letters) to confirm</Label>
                  <Input id="del-confirm" value={typed} onChange={(e) => setTyped(e.target.value)} className="mt-1 max-w-xs" placeholder="DELETE" />
                </div>
                <Button variant="destructive" className="min-h-11" disabled={busy || typed !== 'DELETE'} onClick={() => void requestDeletion()}>
                  {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null} Confirm account deletion
                </Button>
              </div>
            )}
          </>
        ) : null}
      </CardContent>
    </Card>
  );
}
