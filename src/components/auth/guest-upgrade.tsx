'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Alert } from '@/components/ui/alert';
import { getBrowserSupabase } from '@/lib/supabase/browser';
import { apiFetch } from '@/lib/client-api';

/**
 * Converts an anonymous Supabase guest to a permanent email+password user WITHOUT changing auth.users.id.
 * Because uid is preserved, resumes, cover letters, reports and credit ledger stay attached to the same account.
 */
export function GuestUpgradeCard({ onUpgraded }: { onUpgraded?: () => void }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [ageOk, setAgeOk] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function convert(e: React.FormEvent) {
    e.preventDefault();
    if (!ageOk) { setError('Confirm you are 18 or older.'); return; }
    if (password.length < 8) { setError('Choose a password of at least 8 characters.'); return; }
    setBusy(true);
    setError(null);
    const sb = getBrowserSupabase();
    const { error: err } = await sb.auth.updateUser({ email: email.trim(), password });
    if (err) {
      setError('Could not attach this email right now (it may already belong to another account, or need a fresh sign-in). Your guest drafts on this device are safe.');
      setBusy(false);
      return;
    }
    await apiFetch('/api/profile', { method: 'PATCH', body: JSON.stringify({ age_confirmed: true }) }).catch(() => undefined);
    setDone(true);
    onUpgraded?.();
  }

  if (done) {
    return <Alert variant="success" title="Your guest resume is now protected by your email">Same account, same resumes — plus full account credits and re-download access. Keep the email confirmation link in mind (valid 1 hour if confirmation is required).</Alert>;
  }

  return (
    <form onSubmit={convert} className="space-y-3">
      {error ? <Alert variant="danger">{error}</Alert> : null}
      <div>
        <Label htmlFor="guest-up-email">Email address</Label>
        <Input id="guest-up-email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} className="mt-1" placeholder="you@example.com" />
      </div>
      <div>
        <Label htmlFor="guest-up-pass">Create a password</Label>
        <Input id="guest-up-pass" type="password" required minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} className="mt-1" />
      </div>
      <label className="flex min-h-11 items-center gap-2 text-xs text-slate-700 dark:text-slate-200">
        <input type="checkbox" checked={ageOk} onChange={(e) => setAgeOk(e.target.checked)} className="h-4 w-4 accent-blue-700" /> I am 18 or older
      </label>
      <Button type="submit" size="md" disabled={busy}>{busy ? 'Saving permanently…' : 'Save my guest work permanently'}</Button>
    </form>
  );
}
