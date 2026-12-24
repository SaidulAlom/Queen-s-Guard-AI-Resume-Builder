'use client';

import { useCallback, useState } from 'react';
import Link from 'next/link';
import { Loader2, Copy, Download, Lock, FileUp } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Alert } from '@/components/ui/alert';
import { ATS_DISCLAIMER } from '@/features/ats/scoring';
import type { FaqItem } from '@/lib/content/faq';
import { apiFetch } from '@/lib/client-api';
import { TurnstileWidget } from '@/components/turnstile-widget';

export function SearchableFaq({ items }: { items: FaqItem[] }) {
  const [q, setQ] = useState('');
  const [cat, setCat] = useState('All');
  const cats = ['All', ...Array.from(new Set(items.map((i) => i.category)))];
  const term = q.trim().toLowerCase();
  const filtered = items.filter((it) => (cat === 'All' || it.category === cat) && (!term || it.question.toLowerCase().includes(term) || it.answer.toLowerCase().includes(term)));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-3">
        <div className="min-w-0 w-full flex-1 sm:min-w-[220px]">
          <Label htmlFor="faq-search" className="sr-only">Search questions</Label>
          <Input id="faq-search" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search questions (refund, free PDF, consent, ATS…)" />
        </div>
        <Select value={cat} onChange={(e) => setCat(e.target.value)} aria-label="Filter by FAQ category" className="w-full sm:w-auto sm:min-w-[180px]">
          {cats.map((c) => <option key={c} value={c}>{c}</option>)}
        </Select>
      </div>
      {filtered.length === 0 ? (
        <Alert variant="info">No FAQ entry matched “{q}”. Still stuck? <Link href="/contact" className="font-semibold underline">Send a ticket on our Contact page</Link> (AI auto-replies are [V2], so a human reviews your ticket).</Alert>
      ) : (
        <div className="space-y-3">
          {filtered.map((it) => (
            <details key={it.question} className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <summary className="cursor-pointer text-base font-semibold text-slate-900 dark:text-white">{it.question}</summary>
              <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">{it.answer}</p>
              <span className="mt-2 inline-block text-xs text-slate-400">{it.category}</span>
            </details>
          ))}
        </div>
      )}
    </div>
  );
}

export function PublicAtsChecker() {
  const [file, setFile] = useState<File | null>(null);
  const [text, setText] = useState('');
  const [jd, setJd] = useState('');
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ score: number; scoreLabel: string; topFixes: Array<{ title: string; detail: string }>; disclaimer: string; dailyLimitNote: string; aiUsed: boolean } | null>(null);

  async function runCheck(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setResult(null);
    if (!consent) {
      setError('Please tick the consent box so we can process your resume text for this score.');
      return;
    }
    setBusy(true);
    try {
      let out: typeof result;
      if (file) {
        const form = new FormData();
        form.append('file', file);
        form.append('resumeText', text);
        form.append('jd', jd);
        form.append('consent', 'true');
        out = await apiFetch<NonNullable<typeof result>>('/api/public/ats-check', { method: 'POST', body: form });
      } else {
        out = await apiFetch<NonNullable<typeof result>>('/api/public/ats-check', {
          method: 'POST',
          body: JSON.stringify({ resumeText: text, jd, consent: true }),
        });
      }
      setResult(out);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not run ATS check.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="text-xl">Run a free ATS readiness check</CardTitle>
          <p className="text-xs text-slate-500">Upload a PDF/DOCX (≤5 MB, ≤10 pages, selectable text) OR paste resume text (80+ characters). 1 check per day per network on this public tool — no account needed.</p>
        </CardHeader>
        <CardContent>
          <form onSubmit={(e) => void runCheck(e)} className="space-y-4">
            {error ? <Alert variant="danger" title="Could not complete check">{error}</Alert> : null}
            <div className="rounded-lg border-2 border-dashed border-slate-300 p-4 text-center dark:border-slate-700">
              <Label htmlFor="ats-file" className="inline-flex min-h-11 cursor-pointer items-center gap-2 font-medium text-[#1D4ED8]"><FileUp className="h-4 w-4" /> Choose PDF or DOCX file (optional)</Label>
              <Input id="ats-file" type="file" accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document" className="mt-2 mx-auto max-w-md" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
              {file ? <p className="mt-1 text-xs text-slate-600">Selected: {file.name} ({(file.size / 1024).toFixed(0)} KB) — leave text below blank to extract from file.</p> : <p className="mt-1 text-xs text-slate-500">Scanned image PDFs without selectable text are rejected honestly — paste text below instead.</p>}
            </div>
            <div>
              <Label htmlFor="ats-text">Paste resume text {file ? '(optional alongside file)' : '*'}</Label>
              <Textarea id="ats-text" rows={9} value={text} onChange={(e) => setText(e.target.value)} placeholder="Paste the text of your resume here (at least 80 characters)…" className="mt-1" maxLength={60000} />
            </div>
            <div>
              <Label htmlFor="ats-jd">Job description (optional — scores job-fit match against required terms when provided)</Label>
              <Textarea id="ats-jd" rows={5} value={jd} onChange={(e) => setJd(e.target.value.slice(0, 8000))} placeholder="Paste the real job description you are applying to (up to 8,000 characters)…" className="mt-1" maxLength={8000} />
              <p className="mt-1 text-right text-xs text-slate-600">{jd.length}/8,000</p>
            </div>
            <label className="flex min-h-11 cursor-pointer items-start gap-3 text-sm">
              <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-1 h-4 w-4 accent-blue-700" />
              <span>I consent to QueensGuard processing this resume text and optional job description on its server for this one score (not stored in a user account; uploads are cleaned after the session / 24h maximum). Read our <Link href="/privacy" className="text-[#1D4ED8] underline">Privacy Notice</Link>.</span>
            </label>
            <Button type="submit" disabled={busy} className="min-h-11 w-full sm:w-auto">
              {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null} Get my free ATS score
            </Button>
          </form>
        </CardContent>
      </Card>

      {result ? (
        <Card data-testid="public-ats-result" className="border-2 border-blue-200 dark:border-blue-800">
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <CardTitle className="text-xl">Your score: <span className="text-3xl text-[#1D4ED8]">{result.score}</span>/100</CardTitle>
              <Badge variant="default">{result.scoreLabel}</Badge>
            </div>
            <p className="text-xs text-slate-500">{result.aiUsed ? 'AI-assisted scoring' : 'Deterministic scoring by code (scoreResume) — 0 AI credits used, same input always gives this exact score.'}</p>
          </CardHeader>
          <CardContent className="space-y-4">
            <div>
              <h3 className="text-sm font-semibold">Top 3 fixes to consider</h3>
              {result.topFixes.length ? (
                <ol className="mt-2 list-decimal space-y-2 pl-5 text-sm text-slate-700 dark:text-slate-200">
                  {result.topFixes.map((f, i) => <li key={i}><strong>{f.title}</strong> — {f.detail}</li>)}
                </ol>
              ) : (
                <p className="mt-2 text-sm text-slate-600">No top-fix items returned — still review your resume against the specific job post yourself.</p>
              )}
            </div>
            <Alert variant="warning" title="Important disclaimer">{result.disclaimer}</Alert>
            <p className="text-xs text-slate-500">{result.dailyLimitNote}</p>
            <div className="flex flex-wrap gap-2">
              <Button asChild><Link href="/app">Build or improve my resume free</Link></Button>
              <Button asChild variant="outline"><Link href="/signup">Create free account for full breakdown</Link></Button>
            </div>
          </CardContent>
        </Card>
      ) : null}

      <p className="text-xs text-slate-500">{ATS_DISCLAIMER}</p>
    </div>
  );
}

export function PublicCoverLetterForm({ nonce }: { nonce?: string }) {
  const [fullName, setFullName] = useState('');
  const [company, setCompany] = useState('');
  const [roleTitle, setRoleTitle] = useState('');
  const [tone, setTone] = useState<'formal' | 'friendly' | 'confident' | 'concise'>('formal');
  const [skills, setSkills] = useState('');
  const [highlights, setHighlights] = useState('');
  const [workRole, setWorkRole] = useState('');
  const [workCompany, setWorkCompany] = useState('');
  const [educationLine, setEducationLine] = useState('');
  const [token, setToken] = useState<string | null>(null);
  const onToken = useCallback((t: string | null) => setToken(t), []);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [res, setRes] = useState<{ wordCount: number; aiUsed: boolean; creditsUsed: number; modeLabel: string; dailyLimitNote: string; signedIn: boolean; fullText: string | null; previewText: string | null; previewWordCount: number; signInUrl: string } | null>(null);
  const [copied, setCopied] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setRes(null);
    try {
      const out = await apiFetch<NonNullable<typeof res>>('/api/public/cover-letter', {
        method: 'POST',
        body: JSON.stringify({
          fullName, company, roleTitle, tone, skills, highlights, workRole, workCompany, educationLine,
          ...(token ? { turnstileToken: token } : {}),
        }),
      });
      setRes(out);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create letter.');
    } finally {
      setBusy(false);
    }
  }

  function downloadTxt(txt: string) {
    const blob = new Blob([txt], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `cover-letter-${roleTitle.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'application'}.txt`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="text-xl">Free cover letter generator — facts only</CardTitle>
          <p className="text-xs leading-relaxed text-slate-500">1 per day per network · Uses our deterministic rule-based builder on our server (0 AI credits, not labelled as LLM AI) · Guests see a preview; sign in free to view, copy and download the full text. Cover-letter PDF/DOCX export inside the account follows plan entitlements.</p>
        </CardHeader>
        <CardContent>
          <form onSubmit={(e) => void submit(e)} className="space-y-4">
            {error ? <Alert variant="danger">{error}</Alert> : null}
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <Label htmlFor="cl-fullname">Your full name *</Label>
                <Input id="cl-fullname" className="mt-1" value={fullName} onChange={(e) => setFullName(e.target.value)} required minLength={2} maxLength={100} placeholder="Type your real full name" />
              </div>
              <div>
                <Label htmlFor="cl-jobrole">Job title you are applying for *</Label>
                <Input id="cl-jobrole" className="mt-1" value={roleTitle} onChange={(e) => setRoleTitle(e.target.value)} required minLength={2} maxLength={160} placeholder="e.g. Accounts Executive" />
              </div>
              <div>
                <Label htmlFor="cl-comp">Company name</Label>
                <Input id="cl-comp" className="mt-1" value={company} onChange={(e) => setCompany(e.target.value)} maxLength={180} placeholder="e.g. The employer you are applying to" />
              </div>
              <div>
                <Label htmlFor="cl-tone-sel">Tone</Label>
                <Select id="cl-tone-sel" className="mt-1" value={tone} onChange={(e) => setTone(e.target.value as typeof tone)}>
                  <option value="formal">Formal</option>
                  <option value="friendly">Friendly</option>
                  <option value="confident">Confident</option>
                  <option value="concise">Concise</option>
                </Select>
              </div>
              <div>
                <Label htmlFor="cl-workrole">Your current or most recent job title</Label>
                <Input id="cl-workrole" className="mt-1" value={workRole} onChange={(e) => setWorkRole(e.target.value)} maxLength={160} placeholder="Leave blank if fresher" />
              </div>
              <div>
                <Label htmlFor="cl-workco">Your previous employer / college project</Label>
                <Input id="cl-workco" className="mt-1" value={workCompany} onChange={(e) => setWorkCompany(e.target.value)} maxLength={180} />
              </div>
              <div className="sm:col-span-2">
                <Label htmlFor="cl-edu">Highest qualification (one short line)</Label>
                <Input id="cl-edu" className="mt-1" value={educationLine} onChange={(e) => setEducationLine(e.target.value)} maxLength={200} placeholder="e.g. B.Com, 2025" />
              </div>
            </div>
            <div>
              <Label htmlFor="cl-skills">Skills you really have (comma separated, up to 20)</Label>
              <Input id="cl-skills" className="mt-1" value={skills} onChange={(e) => setSkills(e.target.value)} maxLength={600} placeholder="e.g. TallyPrime, Excel, customer communication" />
            </div>
            <div>
              <Label htmlFor="cl-high">Your real highlights (each new line becomes a bullet fact)</Label>
              <Textarea id="cl-high" rows={4} className="mt-1" value={highlights} onChange={(e) => setHighlights(e.target.value)} maxLength={3000} placeholder={'Example format (write YOUR own facts!):\nPrepared daily stock entries in Tally for 2 years\nCoordinated inventory counts with warehouse staff'} />
            </div>
            <TurnstileWidget nonce={nonce} onToken={onToken} />
            <Button type="submit" disabled={busy} className="min-h-11">
              {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null} Build my letter (1 per day per network)
            </Button>
          </form>
        </CardContent>
      </Card>

      {res ? (
        <Card data-testid="public-cl-result">
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <CardTitle className="text-lg">Your letter ({res.wordCount} words)</CardTitle>
              <Badge variant="default">Rule-based · 0 credits</Badge>
            </div>
            <p className="text-xs text-slate-500">{res.modeLabel}</p>
          </CardHeader>
          <CardContent className="space-y-4">
            {res.fullText ? (
              <>
                <pre className="whitespace-pre-wrap rounded-lg bg-slate-50 p-4 text-sm leading-relaxed text-slate-900 dark:bg-slate-800 dark:text-slate-100 font-sans">{res.fullText}</pre>
                <div className="flex flex-wrap gap-2">
                  <Button variant="outline" className="min-h-11" onClick={() => { void navigator.clipboard.writeText(res.fullText || '').then(() => { setCopied(true); setTimeout(() => setCopied(false), 2000); }); }}><Copy className="mr-2 h-4 w-4" /> {copied ? 'Copied!' : 'Copy full text'}</Button>
                  <Button variant="outline" className="min-h-11" onClick={() => downloadTxt(res.fullText || '')}><Download className="mr-2 h-4 w-4" /> Download .txt</Button>
                  <Button asChild variant="ghost" className="min-h-11"><Link href="/app/cover-letters">Edit &amp; export PDF in Cover Letter Studio</Link></Button>
                </div>
              </>
            ) : (
              <div className="space-y-4">
                <pre className="whitespace-pre-wrap rounded-lg bg-slate-50 p-4 text-sm leading-relaxed text-slate-700 dark:bg-slate-800 dark:text-slate-200 font-sans">{res.previewText}</pre>
                <div className="rounded-xl border border-blue-200 bg-blue-50 p-4 dark:border-blue-900 dark:bg-blue-950/30">
                  <p className="flex items-center gap-2 font-semibold text-slate-900 dark:text-white"><Lock className="h-4 w-4 text-[#1D4ED8]" /> Rest of your letter is locked on this free public page</p>
                  <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">Sign in free to see, copy and download the full letter ({res.wordCount} words total; you just read {res.previewWordCount} words). Creating an account is free and does not require payment.</p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <Button asChild size="sm"><Link href={res.signInUrl}>Create free account to view full text</Link></Button>
                    <Button asChild size="sm" variant="outline"><Link href="/login?next=/free-cover-letter-generator">Sign in</Link></Button>
                  </div>
                </div>
              </div>
            )}
            <p className="text-xs text-slate-500">{res.dailyLimitNote}</p>
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
