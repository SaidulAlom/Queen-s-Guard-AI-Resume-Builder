'use client';

import React, { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { Loader2, UserRound, ShieldCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Alert } from '@/components/ui/alert';
import { getBrowserSupabase, getBrowserSupabaseUrl } from '@/lib/supabase/browser';

type TurnstileGlobal = {
  render: (el: HTMLElement, opts: { sitekey: string; callback: (token: string) => void; 'expired-callback'?: () => void; 'error-callback'?: () => void }) => string;
  remove: (id: string) => void;
  reset: (id: string) => void;
};

declare global {
  interface Window { turnstile?: TurnstileGlobal }
}

export function TurnstileField({ siteKey, onToken, resetSignal = 0 }: { siteKey: string; onToken: (token: string | null) => void; resetSignal?: number }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const widgetIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (!siteKey || !containerRef.current) return;
    let cancelled = false;
    const tryRender = () => {
      if (cancelled || !containerRef.current || widgetIdRef.current) return;
      if (window.turnstile) {
        widgetIdRef.current = window.turnstile.render(containerRef.current, {
          sitekey: siteKey,
          callback: (token) => onToken(token),
          'expired-callback': () => onToken(null),
          'error-callback': () => onToken(null),
        });
      } else {
        setTimeout(tryRender, 250);
      }
    };
    if (!document.querySelector('script[data-qg-turnstile]')) {
      const s = document.createElement('script');
      s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js';
      s.async = true;
      s.defer = true;
      s.setAttribute('data-qg-turnstile', '1');
      document.head.appendChild(s);
    }
    tryRender();
    return () => {
      cancelled = true;
      if (window.turnstile && widgetIdRef.current) {
        try { window.turnstile.remove(widgetIdRef.current); } catch { /* ignore */ }
        widgetIdRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [siteKey]);

  useEffect(() => {
    if (resetSignal > 0 && window.turnstile && widgetIdRef.current) {
      try { window.turnstile.reset(widgetIdRef.current); } catch { /* ignore */ }
    }
  }, [resetSignal]);

  if (!siteKey) return null;
  return <div ref={containerRef} className="my-2" />;
}

async function recordConsentAndProfile(afterSignup: boolean) {
  await Promise.allSettled([
    fetch('/api/profile', {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ age_confirmed: true }),
    }),
    ...(afterSignup
      ? [fetch('/api/consents', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ action: 'grant', purpose: 'terms_acceptance' }),
        })]
      : []),
  ]);
}

export function GuestButton({ nextPath = '/app', label = 'Continue as guest — no email needed', className }: { nextPath?: string; label?: string; className?: string }) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function startGuest() {
    setLoading(true);
    setError(null);
    try {
      const sb = getBrowserSupabase();
      const { error: err } = await sb.auth.signInAnonymously();
      if (err) {
        setError('Could not start a guest session right now. Please try again in a moment.');
        setLoading(false);
        return;
      }
      await recordConsentAndProfile(false);
      router.push(nextPath);
      router.refresh();
    } catch {
      setError('Guest session service is unavailable right now.');
      setLoading(false);
    }
  }

  return (
    <div className={className}>
      <Button type="button" variant="outline" size="lg" className="w-full" onClick={startGuest} disabled={loading}>
        {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <UserRound className="h-4 w-4" />}
        {loading ? 'Opening your workspace…' : label}
      </Button>
      {error ? <p className="mt-2 text-xs text-[#B91C1C]" role="alert">{error}</p> : null}
    </div>
  );
}

function GoogleButton({
  nextPath,
  isSignup = false,
  ageConfirmed = true,
}: {
  nextPath: string;
  isSignup?: boolean;
  ageConfirmed?: boolean;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function startGoogle() {
    setError(null);
    if (isSignup && !ageConfirmed) {
      setError('Please tick the 18+ age and Terms confirmation box on this form before continuing with Google.');
      return;
    }
    setBusy(true);
    try {
      // Check provider enablement first so users never land on GoTrue's raw JSON 400 error page.
      try {
        const settingsRes = await fetch(`${getBrowserSupabaseUrl()}/auth/v1/settings`, {
          headers: { apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? '' },
          credentials: 'include',
        });
        if (settingsRes.ok) {
          const settingsJson = (await settingsRes.json()) as { external?: { google?: boolean } };
          if (settingsJson.external && settingsJson.external.google === false) {
            setError('Google sign-in is not switched on yet on this server — it needs a Google Cloud OAuth Client ID and Secret added to Supabase Auth first. You can use email & password below right now (or continue as a guest), and Google will work as soon as the provider credentials are added.');
            setBusy(false);
            return;
          }
        }
      } catch {
        // If settings probe is unreachable, fall through to normal signInWithOAuth handling below.
      }

      const sb = getBrowserSupabase();
      const flow = isSignup ? 'signup' : 'login';
      const redirectTo = `${window.location.origin}/auth/callback?flow=${flow}&next=${encodeURIComponent(nextPath)}`;
      const { data, error: oauthError } = await sb.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo,
          scopes: 'openid email profile',
          queryParams: { prompt: 'select_account' },
          skipBrowserRedirect: true,
        },
      });
      if (oauthError) {
        const raw = oauthError.message || '';
        const providerOff = /not enabled|unsupported provider|provider .* could not be found/i.test(raw);
        setError(
          providerOff
            ? 'Google sign-in is not enabled yet on this Supabase Auth project. You can sign in with email below — admin must enable the Google provider with Google Cloud Client ID and Secret.'
            : `Could not start Google sign-in: ${raw}`,
        );
        setBusy(false);
        return;
      }
      if (!data?.url) {
        setError('Google sign-in could not return a redirect link right now. Please use email sign-in below.');
        setBusy(false);
        return;
      }
      // With skipBrowserRedirect: true, PKCE code verifier is already saved by supabase-js; navigate exactly once.
      window.location.assign(data.url);
    } catch {
      setError('Could not reach Google sign-in right now. Please check your connection or sign in with email below.');
      setBusy(false);
    }
  }

  return (
    <div className="space-y-2">
      <Button type="button" variant="outline" size="lg" className="w-full" disabled={busy} onClick={startGoogle}>
        {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : (
          <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4 shrink-0" focusable="false">
            <path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z" />
            <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z" />
            <path fill="#FBBC05" d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z" />
            <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z" />
          </svg>
        )}
        {busy ? 'Redirecting to Google…' : 'Continue with Google'}
      </Button>
      {error ? <Alert variant="danger">{error}</Alert> : null}
    </div>
  );
}

export function CompleteProfileForm({ nextPath = '/app' }: { nextPath?: string }) {
  const router = useRouter();
  const [ageOk, setAgeOk] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function confirm(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    if (!ageOk) {
      setError('Please confirm you are 18 or older to continue.');
      return;
    }
    setBusy(true);
    try {
      const [profileRes, consentRes] = await Promise.all([
        fetch('/api/profile', {
          method: 'PATCH',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ age_confirmed: true }),
        }),
        fetch('/api/consents', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ action: 'grant', purpose: 'terms_acceptance', metadata: { source: 'complete_profile_form' } }),
        }),
      ]);
      if (!profileRes.ok || !consentRes.ok) {
        setError('Could not save your confirmation right now. Please try again.');
        setBusy(false);
        return;
      }
      router.push(nextPath);
      router.refresh();
    } catch {
      setError('Network error while saving your confirmation. Please try again.');
      setBusy(false);
    }
  }

  return (
    <form onSubmit={confirm} className="space-y-4" noValidate>
      {error ? <Alert variant="danger">{error}</Alert> : null}
      <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-slate-200 p-3 text-sm leading-relaxed dark:border-slate-700">
        <input
          type="checkbox"
          checked={ageOk}
          onChange={(e) => setAgeOk(e.target.checked)}
          className="mt-0.5 h-4 w-4 accent-blue-700"
          required
        />
        <span>
          I confirm I am <strong>18 or older</strong> and accept the <Link href="/terms" className="text-[#1D4ED8] underline">Terms</Link> and <Link href="/privacy" className="text-[#1D4ED8] underline">Privacy Notice</Link>.
        </span>
      </label>
      <Button type="submit" size="lg" className="w-full" disabled={busy}>
        {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : null}
        {busy ? 'Saving…' : 'Continue to QueensGuard'}
      </Button>
    </form>
  );
}

export function LoginForm({ nextPath = '/app', googleEnabled = false }: { nextPath?: string; googleEnabled?: boolean }) {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const sb = getBrowserSupabase();
    const { error: err } = await sb.auth.signInWithPassword({ email: email.trim(), password });
    if (err) {
      setError('We couldn’t sign you in with those details. Check your email and password, or use “Forgot password?”.');
      setBusy(false);
      return;
    }
    router.push(nextPath);
    router.refresh();
  }

  return (
    <div className="space-y-5">
      {googleEnabled ? <GoogleButton nextPath={nextPath} /> : null}
      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        {error ? <Alert variant="danger">{error}</Alert> : null}
        <div>
          <Label htmlFor="login-email">Email address</Label>
          <Input id="login-email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" />
        </div>
        <div>
          <div className="flex items-center justify-between">
            <Label htmlFor="login-password">Password</Label>
            <Link href="/forgot-password" className="text-xs font-medium text-[#1D4ED8] hover:underline">Forgot password?</Link>
          </div>
          <Input id="login-password" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
        </div>
        <Button type="submit" size="lg" className="w-full" disabled={busy || !email || !password}>
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null} Sign in
        </Button>
      </form>
      <div className="relative py-1 text-center text-xs text-slate-500 before:absolute before:inset-x-0 before:top-1/2 before:z-0 before:h-px before:bg-slate-200 dark:before:bg-slate-700">
        <span className="relative z-10 bg-white px-3 dark:bg-slate-900">or try without an account</span>
      </div>
      <GuestButton nextPath={nextPath} />
      <p className="text-center text-sm text-slate-600 dark:text-slate-300">
        New to QueensGuard? <Link href={`/signup?next=${encodeURIComponent(nextPath)}`} className="font-semibold text-[#1D4ED8] hover:underline">Create a free account</Link>
      </p>
    </div>
  );
}

export function SignupForm({ nextPath = '/app', googleEnabled = false }: { nextPath?: string; googleEnabled?: boolean }) {
  const router = useRouter();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [ageOk, setAgeOk] = useState(false);
  const [marketing, setMarketing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!ageOk) {
      setError('You must confirm that you are 18 or older to use QueensGuard at launch.');
      return;
    }
    if (password.length < 8) {
      setError('Choose a password of at least 8 characters.');
      return;
    }
    setBusy(true);
    const sb = getBrowserSupabase();
    const { data, error: err } = await sb.auth.signUp({
      email: email.trim(),
      password,
      options: {
        emailRedirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(nextPath)}`,
        data: { full_name: name.trim(), age_confirmed: true },
      },
    });
    if (err) {
      // Do not disclose whether an email is already registered.
      if (err.message.toLowerCase().includes('rate') || err.status === 429) {
        setError('Too many sign-up attempts from this network right now. Please wait a little while and try again.');
        setBusy(false);
        return;
      }
      // For password policy or weak input validation errors where Supabase rejects format, give safe format hint.
      if (err.message.toLowerCase().includes('password')) {
        setError('Password must be at least 8 characters and meet the server password policy.');
        setBusy(false);
        return;
      }
      // Treat other errors with the same non-enumerating path so we never confirm account existence.
      router.push(`/verify?email=${encodeURIComponent(email.trim())}`);
      return;
    }

    if (data.session) {
      await recordConsentAndProfile(true);
      if (marketing) {
        await fetch('/api/consents', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ action: 'grant', purpose: 'marketing' }),
        }).catch(() => undefined);
      }
      router.push(nextPath);
      router.refresh();
      return;
    }
    router.push(`/verify?email=${encodeURIComponent(email.trim())}`);
  }

  return (
    <div className="space-y-5">
      {googleEnabled ? <GoogleButton nextPath={nextPath} isSignup ageConfirmed={ageOk} /> : null}
      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        {error ? <Alert variant="danger">{error}</Alert> : null}
        <div>
          <Label htmlFor="signup-name">Your name (optional)</Label>
          <Input id="signup-name" type="text" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Priya Sharma" />
        </div>
        <div>
          <Label htmlFor="signup-email">Email address</Label>
          <Input id="signup-email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" />
        </div>
        <div>
          <Label htmlFor="signup-password">Password</Label>
          <Input id="signup-password" type="password" autoComplete="new-password" required minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} aria-describedby="password-hint" />
          <p id="password-hint" className="mt-1 text-xs text-slate-500">At least 8 characters.</p>
        </div>
        <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-slate-200 p-3 text-xs leading-relaxed dark:border-slate-700">
          <input id="signup-age-confirm" type="checkbox" checked={ageOk} onChange={(e) => setAgeOk(e.target.checked)} className="mt-0.5 h-4 w-4 accent-blue-700" required />
          <span>
            I confirm I am <strong>18 or older</strong> and accept the <Link href="/terms" className="text-[#1D4ED8] underline">Terms</Link> and <Link href="/privacy" className="text-[#1D4ED8] underline">Privacy Notice</Link>.
          </span>
        </label>
        <label className="flex cursor-pointer items-start gap-3 px-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
          <input type="checkbox" checked={marketing} onChange={(e) => setMarketing(e.target.checked)} className="mt-0.5 h-4 w-4 accent-blue-700" />
          <span>Send me occasional resume tips and product updates (optional — never required, and you can withdraw anytime).</span>
        </label>
        <Button type="submit" size="lg" className="w-full" disabled={busy}>
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null} Create free account
        </Button>
        <p className="text-xs text-slate-500 dark:text-slate-400">You can edit your resume before verifying email. Only payments need a verified email.</p>
      </form>
      <GuestButton nextPath={nextPath} />
      <p className="text-center text-sm text-slate-600 dark:text-slate-300">
        Already have an account? <Link href="/login" className="font-semibold text-[#1D4ED8] hover:underline">Sign in</Link>
      </p>
    </div>
  );
}

export function VerifyForm({ initialEmail = '' }: { initialEmail?: string }) {
  const router = useRouter();
  const [email, setEmail] = useState(initialEmail);
  const [token, setToken] = useState('');
  const [busy, setBusy] = useState(false);
  const [resendCooldown, setResendCooldown] = useState(0);
  const [message, setMessage] = useState<string | null>(
    initialEmail ? `If a confirmation link or code was needed for ${initialEmail}, it has been sent. Links expire after 1 hour.` : null,
  );
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const t = setTimeout(() => setResendCooldown((n) => Math.max(0, n - 1)), 1000);
    return () => clearTimeout(t);
  }, [resendCooldown]);

  async function verifyCode(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const sb = getBrowserSupabase();
    const cleanToken = token.trim();
    const { error: err } = await sb.auth.verifyOtp({ email: email.trim(), token: cleanToken, type: 'signup' });
    if (err) {
      // Some flows use email magic-link type for token verification
      const second = await sb.auth.verifyOtp({ email: email.trim(), token: cleanToken, type: 'email' });
      if (second.error) {
        setError('That code is invalid, already used, or expired. Links expire after 1 hour — request a fresh one below.');
        setBusy(false);
        return;
      }
    }
    await recordConsentAndProfile(true);
    router.push('/app');
    router.refresh();
  }

  async function resend() {
    if (!email.trim()) {
      setError('Enter your email address first.');
      return;
    }
    setBusy(true);
    setError(null);
    const sb = getBrowserSupabase();
    await sb.auth.resend({
      type: 'signup',
      email: email.trim(),
      options: { emailRedirectTo: `${window.location.origin}/auth/callback?next=/app` },
    });
    setMessage(`If an unconfirmed account exists for ${email.trim()}, a fresh link has been sent. Links expire after 1 hour.`);
    setResendCooldown(45);
    setBusy(false);
  }

  return (
    <div className="space-y-5">
      <div className="flex items-start gap-3 rounded-lg bg-blue-50 p-3 text-xs text-blue-950 dark:bg-blue-950/40 dark:text-blue-100">
        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" />
        <p>For your security, links expire after 1 hour and work once. Codes may also be sent depending on your email template settings.</p>
      </div>
      {message ? <Alert variant="info">{message}</Alert> : null}
      {error ? <Alert variant="danger">{error}</Alert> : null}
      <form onSubmit={verifyCode} className="space-y-4">
        <div>
          <Label htmlFor="verify-email">Email address</Label>
          <Input id="verify-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" />
        </div>
        <div>
          <Label htmlFor="verify-token">6-digit code from your email (if your email contains a code)</Label>
          <Input id="verify-token" inputMode="numeric" maxLength={8} value={token} onChange={(e) => setToken(e.target.value)} placeholder="123456" />
        </div>
        <Button type="submit" size="lg" className="w-full" disabled={busy || !email.trim() || token.trim().length < 6}>
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null} Verify email
        </Button>
      </form>
      <Button type="button" variant="outline" className="w-full" onClick={resend} disabled={busy || resendCooldown > 0}>
        {resendCooldown > 0 ? `Send new link in ${resendCooldown}s` : 'Send me a fresh confirmation link'}
      </Button>
      <p className="text-center text-sm text-slate-600 dark:text-slate-300">
        Already verified? <Link href="/login" className="font-semibold text-[#1D4ED8] hover:underline">Sign in</Link>
      </p>
    </div>
  );
}

export function ForgotPasswordForm() {
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const sb = getBrowserSupabase();
    await sb.auth.resetPasswordForEmail(email.trim(), {
      redirectTo: `${window.location.origin}/auth/callback?next=/reset-password`,
    }).catch(() => undefined);
    // Always identical response regardless of whether the account exists.
    setSent(true);
    setBusy(false);
  }

  if (sent) {
    return (
      <div className="space-y-4">
        <Alert variant="success" title="Check your inbox">
          If an account exists for <strong>{email}</strong>, a password reset link is on its way. Links expire in 1 hour and can be used once.
        </Alert>
        <p className="text-xs text-slate-500">Didn’t get it within a few minutes? Check spam/promotions, or make sure you typed the email exactly as registered.</p>
        <Button type="button" variant="outline" className="w-full" onClick={() => setSent(false)}>Use another email address</Button>
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <div>
        <Label htmlFor="forgot-email">Email address</Label>
        <Input id="forgot-email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" />
      </div>
      <Button type="submit" size="lg" className="w-full" disabled={busy || !email.trim()}>
        {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null} Send reset link
      </Button>
    </form>
  );
}

export function ResetPasswordForm() {
  const router = useRouter();
  const [sessionReady, setSessionReady] = useState<boolean | null>(null);
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  useEffect(() => {
    let active = true;
    getBrowserSupabase().auth.getUser().then(({ data }) => {
      if (active) setSessionReady(Boolean(data.user));
    }).catch(() => { if (active) setSessionReady(false); });
    return () => { active = false; };
  }, []);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (password.length < 8) { setError('Password must be at least 8 characters.'); return; }
    if (password !== confirm) { setError('The two passwords do not match.'); return; }
    setBusy(true);
    const sb = getBrowserSupabase();
    const { error: err } = await sb.auth.updateUser({ password });
    if (err) {
      setError('Could not update password. The link may have expired (links last 1 hour). Request a new one.');
      setBusy(false);
      return;
    }
    await sb.auth.signOut({ scope: 'others' }).catch(() => undefined);
    setDone(true);
    setTimeout(() => router.push('/app'), 1800);
  }

  if (done) {
    return <Alert variant="success" title="Password updated">Your password is updated and other sessions were signed out. Taking you to your dashboard…</Alert>;
  }
  if (sessionReady === null) {
    return <p className="text-sm text-slate-600 dark:text-slate-300">Checking your reset link…</p>;
  }
  if (!sessionReady) {
    return (
      <div className="space-y-4">
        <Alert variant="warning" title="Reset link is invalid or expired">
          Reset links work once and expire in 1 hour. Also, signing in via another device first can invalidate the link.
        </Alert>
        <Button asChild className="w-full"><Link href="/forgot-password">Request a new reset link</Link></Button>
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      {error ? <Alert variant="danger">{error}</Alert> : null}
      <div>
        <Label htmlFor="new-password">New password</Label>
        <Input id="new-password" type="password" autoComplete="new-password" required minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} />
        <p className="mt-1 text-xs text-slate-500">At least 8 characters.</p>
      </div>
      <div>
        <Label htmlFor="confirm-password">Confirm new password</Label>
        <Input id="confirm-password" type="password" autoComplete="new-password" required minLength={8} value={confirm} onChange={(e) => setConfirm(e.target.value)} />
      </div>
      <Button type="submit" size="lg" className="w-full" disabled={busy}>
        {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null} Set new password
      </Button>
    </form>
  );
}
