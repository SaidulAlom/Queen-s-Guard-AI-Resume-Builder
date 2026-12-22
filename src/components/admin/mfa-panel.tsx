'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Loader2, ShieldCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Alert } from '@/components/ui/alert';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { getBrowserSupabase } from '@/lib/supabase/browser';

interface TotpFactor {
  id: string;
  status: 'verified' | 'unverified';
}

export function AdminMfaPanel({ hasAdminRole }: { hasAdminRole: boolean }) {
  const router = useRouter();
  const [factors, setFactors] = useState<TotpFactor[] | null>(null);
  const [enrollData, setEnrollData] = useState<{ id: string; qr: string; secret: string } | null>(null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  async function loadFactors() {
    const sb = getBrowserSupabase();
    const { data, error } = await sb.auth.mfa.listFactors();
    if (error) setErr(error.message);
    else {
      const totp = (data?.totp ?? []) as TotpFactor[];
      setFactors(totp);
    }
  }

  async function refreshInitial() {
    if (factors === null && !busy) {
      setBusy(true);
      await loadFactors();
      setBusy(false);
    }
  }

  async function startEnroll() {
    setBusy(true);
    setErr(null);
    setMsg(null);
    try {
      const sb = getBrowserSupabase();
      await loadFactors();
      const { data, error } = await sb.auth.mfa.enroll({ factorType: 'totp', friendlyName: `QueensGuard Admin TOTP ${new Date().toISOString().slice(0, 10)}` });
      if (error || !data) throw error || new Error('Enrollment failed.');
      setEnrollData({ id: data.id, qr: data.totp.qr_code, secret: data.totp.secret });
      setMsg('Scan the QR code with an authenticator app (or type the secret key), then enter the 6-digit code below.');
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not start 2FA setup.');
    } finally {
      setBusy(false);
    }
  }

  async function verifyCode(factorId: string) {
    setBusy(true);
    setErr(null);
    try {
      const sb = getBrowserSupabase();
      const { data: chal, error: chErr } = await sb.auth.mfa.challenge({ factorId });
      if (chErr || !chal) throw chErr || new Error('Could not start verification challenge.');
      const { error: verErr } = await sb.auth.mfa.verify({ factorId, challengeId: chal.id, code: code.trim() });
      if (verErr) throw verErr;
      await sb.auth.refreshSession();
      setMsg('Two-factor verification succeeded — your session is now AAL2.');
      setEnrollData(null);
      setCode('');
      await loadFactors();
      setTimeout(() => { router.push('/admin'); router.refresh(); }, 800);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Invalid code — check your authenticator clock and try again.');
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    let active = true;
    const sb = getBrowserSupabase();
    sb.auth.mfa.listFactors().then(({ data }) => {
      if (active) setFactors(((data?.totp ?? []) as TotpFactor[]));
    }).catch(() => { if (active) setFactors([]); });
    return () => { active = false; };
  }, []);

  return (
    <div className="mx-auto max-w-xl px-4 py-12">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><ShieldCheck className="h-5 w-5 text-[#1D4ED8]" /> Administrator two-factor authentication (TOTP)</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4 text-sm">
          {!hasAdminRole ? <Alert variant="warning">Your current account does not have the `admin` role. Only accounts in `user_roles` with role `admin` can access `/admin`.</Alert> : null}
          {msg ? <Alert variant="success">{msg}</Alert> : null}
          {err ? <Alert variant="danger">{err}</Alert> : null}

          {factors === null ? (
            <Button onClick={() => void refreshInitial()} disabled={busy} variant="outline" className="min-h-11">{busy ? 'Loading…' : 'Load my 2FA status'}</Button>
          ) : null}

          {enrollData ? (
            <div className="space-y-3 rounded-lg border border-blue-200 bg-blue-50/40 p-4 dark:border-blue-900 dark:bg-blue-950/20">
              <p className="font-semibold">Scan with Google Authenticator / 1Password / Authy</p>
              {/* qr is an SVG data URI produced by Supabase GoTrue */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={enrollData.qr} alt="TOTP QR code for authenticator app" className="h-44 w-44 bg-white p-2" />
              <p className="break-all text-xs">Manual secret key: <code className="rounded bg-white px-2 py-1 font-mono dark:bg-slate-900">{enrollData.secret}</code></p>
              <Label htmlFor="mfa-code-enroll">6-digit code from your app</Label>
              <Input id="mfa-code-enroll" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} placeholder="123456" />
              <Button onClick={() => void verifyCode(enrollData.id)} disabled={busy || code.length !== 6} className="min-h-11">
                {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null} Verify &amp; activate 2FA
              </Button>
            </div>
          ) : null}

          {factors !== null ? (
            <div className="space-y-3">
              {factors.filter((f) => f.status === 'verified').length > 0 ? (
                factors.filter((f) => f.status === 'verified').map((f) => (
                  <div key={f.id} className="rounded-lg border border-slate-200 p-3 space-y-2 dark:border-slate-700">
                    <p className="text-xs font-semibold">Verified authenticator factor ({f.id.slice(0, 8)}…)</p>
                    <Label className="text-xs">Enter current 6-digit code to verify this session</Label>
                    <Input inputMode="numeric" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} className="w-40" />
                    <Button onClick={() => void verifyCode(f.id)} disabled={busy || code.length !== 6} className="min-h-11">Verify session (AAL2)</Button>
                  </div>
                ))
              ) : null}
              <Button onClick={() => void startEnroll()} disabled={busy} variant="outline" className="min-h-11">Add another authenticator app</Button>
            </div>
          ) : null}

          <div className="pt-2 text-xs"><Link href="/admin" className="text-[#1D4ED8] underline">Back to admin</Link> · <Link href="/app" className="underline">Workspace</Link></div>
        </CardContent>
      </Card>
    </div>
  );
}
