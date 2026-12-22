import type { Metadata } from 'next';
import Link from 'next/link';
import { MarketingShell } from '@/components/public/marketing-shell';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { getServerEnv } from '@/lib/env';
import { publicMetadata } from '@/lib/seo';
import { ATS_DISCLAIMER } from '@/features/ats/scoring';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = publicMetadata({
  title: 'Features — Fact-Locked AI, Deterministic ATS Scoring & Truthful Export',
  description: 'Fact Ledger, never-invent suggestions, ATS scoring by code, AI diff previews, JD tailoring, cover letters with 4 tones and safe PDF/DOCX export.',
  path: '/features',
});

export default function FeaturesPage() {
  const env = getServerEnv();
  const externalAiOn = Boolean(env.geminiApiKey || env.openaiApiKey || env.anthropicApiKey);

  return (
    <MarketingShell>
      <section className="border-b border-slate-200 bg-white py-12 dark:border-slate-800 dark:bg-slate-900">
        <div className="mx-auto max-w-5xl px-4 sm:px-6">
          <h1 className="text-3xl font-extrabold tracking-tight sm:text-4xl">Features built around one rule: your resume must be true</h1>
          <p className="mt-3 max-w-3xl text-base text-slate-600 dark:text-slate-300">
            Here is what is live on this site right now, what runs without external AI keys, and what is planned for [V2] — written plainly so nothing surprises you.
          </p>
          <div className="mt-4 flex flex-wrap items-center gap-2 text-xs">
            <Badge variant={externalAiOn ? 'default' : 'warning'}>
              {externalAiOn ? 'External AI provider key configured on this deployment' : 'External AI provider keys NOT configured — rule-based fallback active and labelled honestly'}
            </Badge>
          </div>
        </div>
      </section>

      <div className="mx-auto max-w-5xl space-y-6 px-4 py-12 sm:px-6">
        <div className="grid gap-6 md:grid-cols-2">
          <Card>
            <CardHeader><CardTitle>Fact Ledger &amp; Fact-Locked Editor (Live — MVP)</CardTitle></CardHeader>
            <CardContent className="space-y-2 text-sm text-slate-600 dark:text-slate-300">
              <p>Every employer, degree, job title, date, skill and project you enter is stored in your Fact Ledger (<code>buildFactLedger</code>). AI prompts and local builders draw facts from that ledger.</p>
              <p>When AI writes something with a number, company, degree, or certificate not in your ledger — or tries to obey instructions hidden inside a pasted job post — <code className="rounded bg-slate-100 px-1 dark:bg-slate-800">validateFactGrounding</code> flags it before you apply it.</p>
              <p><strong>What is never gated by AI:</strong> manual typing, editing, reordering sections, moving bullets, and saving drafts locally. No plan or AI consent is needed to type.</p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle>Before / After Diffs — You Approve One by One</CardTitle></CardHeader>
            <CardContent className="space-y-2 text-sm text-slate-600 dark:text-slate-300">
              <p>Suggestions arrive as diffs with the exact before and after wording, an explanation, and the fact IDs cited from your own ledger. Click Apply on the ones you like, Skip the ones you don’t, or Undo an applied change.</p>
              <p>If you skip an unsupported claim, we show you the honest alternative: answer a question about what you really did, and only your answer gets added to your facts.</p>
              <p>Offline? AI unreachable? The editor keeps working locally and tells you politely without losing your cursor position.</p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle>Deterministic ATS Readiness Score</CardTitle></CardHeader>
            <CardContent className="space-y-2 text-sm text-slate-600 dark:text-slate-300">
              <p>Runs on pure TypeScript code (<code>scoreResume</code> in <code>src/features/ats/scoring.ts</code>), never an LLM call, so the same resume always gets the exact same score.</p>
              <p>Measures parseability (20), completeness (15), job-description keyword match (30 when a JD is given; rescaled to the 70 non-JD points otherwise), skills backed by evidence (10), achievement quality (15) and grammar consistency (10).</p>
              <p className="text-xs font-medium text-[#B45309]">{ATS_DISCLAIMER}</p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle>JD Tailoring &amp; Honest Gap List</CardTitle></CardHeader>
            <CardContent className="space-y-2 text-sm text-slate-600 dark:text-slate-300">
              <p>Paste a real job description and see matched keywords from your resume alongside missing keywords. Matched keywords get highlighted in context; missing ones are clearly labelled <strong>not in your resume</strong> — never silently pasted into your skills.</p>
              <p>Deep JD analysis (<code>jd_analysis</code> AI task) breaks requirements into must-have and preferred buckets when AI is consented and configured.</p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle>Cover Letter Studio — 200–350 Words</CardTitle></CardHeader>
            <CardContent className="space-y-2 text-sm text-slate-600 dark:text-slate-300">
              <p>Generate letters from your resume facts in 4 tones: <strong>Formal, Friendly, Confident, Concise</strong>. Typed company name and role title appear in the letter — your facts are never altered to flatter the company.</p>
              <p>Our rule-based fact-locked builder (<code>/api/cover-letters/draft</code> and public <code>/api/public/cover-letter</code>) works without external AI and without spending AI credits, and is always labelled rule-based. Cover-letter PDF/DOCX export requires cover-letter entitlement.</p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle>Safe Imports &amp; Real PDF / DOCX Export</CardTitle></CardHeader>
            <CardContent className="space-y-2 text-sm text-slate-600 dark:text-slate-300">
              <p>Upload PDF or DOCX up to 5 MB / 10 pages. Checks real file magic bytes, MIME, OOXML ZIP bomb protection, and rejects macro-enabled (.docm) or active-content files. Originals are deleted after 24 hours.</p>
              <p>We do not run OCR on scanned image-only PDFs at MVP (they are rejected honestly with instructions to paste text). Exported PDFs are selectable text on A4 or US Letter, not screenshots.</p>
              <p>India-first defaults: A4 paper, city/state (full street address not required), optional INR formatting (never currency-converted to USD automatically).</p>
            </CardContent>
          </Card>
        </div>

        <Card className="border-amber-200 dark:border-amber-900">
          <CardHeader>
            <div className="flex flex-wrap items-center gap-2">
              <CardTitle>What is NOT part of MVP ([V2] / Later — never sold on today’s plan cards)</CardTitle>
              <Badge variant="warning">[V2]</Badge>
            </div>
          </CardHeader>
          <CardContent className="grid gap-2 text-sm text-slate-600 sm:grid-cols-2 dark:text-slate-300">
            <div>• LinkedIn profile optimiser <Badge variant="neutral">V2</Badge></div>
            <div>• Interview preparation questions <Badge variant="neutral">V2</Badge></div>
            <div>• Salary negotiation scripts <Badge variant="neutral">V2</Badge></div>
            <div>• Resignation letter templates <Badge variant="neutral">V2</Badge></div>
            <div>• Hindi / Assamese / Bengali translation (waits on Indic font conjunct-shaping tests) <Badge variant="neutral">V2</Badge></div>
            <div>• 9 extra catalogue designs kept inactive by default so MVP launches with 6 hand-picked layouts</div>
            <div>• International cards / non-INR currency checkout (India INR via Razorpay at MVP) <Badge variant="neutral">[V2]</Badge></div>
            <div>• Institutional college portal (/org), public developer API, AI auto-answers on FAQ/chat <Badge variant="neutral">V2</Badge></div>
            <div className="sm:col-span-2 pt-2 text-xs">
              Growth features such as two-sided referrals (PRD 21.4) are marked [V2] — we show the exact rules transparently and only let them run when explicitly enabled in the database. <Link href="/for-colleges" className="text-[#1D4ED8] underline">College pilot info</Link>.
            </div>
          </CardContent>
        </Card>

        <div className="flex flex-wrap gap-3">
          <Link href="/app/new" className="rounded-lg bg-[#1D4ED8] px-5 py-3 text-sm font-semibold text-white">Open the editor free</Link>
          <Link href="/free-ats-checker" className="rounded-lg border border-slate-300 bg-white px-5 py-3 text-sm font-semibold text-slate-800 dark:bg-slate-900 dark:text-white dark:border-slate-700">Free ATS checker</Link>
          <Link href="/free-cover-letter-generator" className="rounded-lg border border-slate-300 bg-white px-5 py-3 text-sm font-semibold text-slate-800 dark:bg-slate-900 dark:text-white dark:border-slate-700">Free cover letter generator</Link>
        </div>
      </div>
    </MarketingShell>
  );
}
