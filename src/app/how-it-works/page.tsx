import type { Metadata } from 'next';
import Link from 'next/link';
import { MarketingShell } from '@/components/public/marketing-shell';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { publicMetadata } from '@/lib/seo';

export const metadata: Metadata = publicMetadata({
  title: 'How QueensGuard Works — Step by Step, Guest to Download',
  description: 'Start in one click without an account, pick fresher, experienced or career switch flow, add real facts, tailor to jobs safely and download a free basic PDF.',
  path: '/how-it-works',
});

export default function HowItWorksPage() {
  return (
    <MarketingShell>
      <section className="border-b border-slate-200 bg-white py-12 dark:border-slate-800 dark:bg-slate-900">
        <div className="mx-auto max-w-5xl px-4 sm:px-6">
          <h1 className="text-3xl font-extrabold tracking-tight sm:text-4xl">How it works — from first click to your PDF</h1>
          <p className="mt-3 max-w-3xl text-base text-slate-600 dark:text-slate-300">A transparent walkthrough of the real flows built into the product, including what guests can do and what needs a free account.</p>
        </div>
      </section>

      <div className="mx-auto max-w-5xl space-y-6 px-4 py-10 sm:px-6">
        <div className="grid gap-5 md:grid-cols-2">
          <Card>
            <CardHeader><CardTitle>1. Open the editor immediately</CardTitle></CardHeader>
            <CardContent className="space-y-2 text-sm text-slate-600 dark:text-slate-300">
              <p>Click <strong>Create free</strong> on the home page — you land directly in the editor at <code>/app/new</code>. No credit card, no login wall before you type your first word.</p>
              <p>Your drafts auto-save in your browser’s local storage on this device. If your connection drops, you can keep editing offline; the offline banner tells you your local draft is safe.</p>
            </CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle>2. Pick the flow that fits you</CardTitle></CardHeader>
            <CardContent className="space-y-2 text-sm text-slate-600 dark:text-slate-300">
              <p><strong>Fresher:</strong> projects, internships and education come forward; empty “Experience” is hidden by default so your page looks clean.</p>
              <p><strong>Experienced:</strong> work history with achievement bullets leads.</p>
              <p><strong>Career switch:</strong> summary bridges your old role and target role, skills and transferable projects are emphasised.</p>
            </CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle>3. Type yourself OR import PDF/DOCX</CardTitle></CardHeader>
            <CardContent className="space-y-2 text-sm text-slate-600 dark:text-slate-300">
              <p>Type manually for free forever (unlimited edits, zero credits). Or upload an existing PDF/DOCX (max 5 MB, max 10 pages).</p>
              <p>We never overwrite your resume silently: the <strong>Import Review</strong> modal shows extracted fields alongside your current resume, and you choose what to merge, replace, or save as a new resume.</p>
            </CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle>4. Tailor to a job — never invent</CardTitle></CardHeader>
            <CardContent className="space-y-2 text-sm text-slate-600 dark:text-slate-300">
              <p>Paste a job description to see matched keywords vs. honest gaps. In Tailor, suggestions appear one diff at a time citing your facts.</p>
              <p>External AI (e.g. Gemini/OpenAI) only runs when a provider API key is configured on the server AND you have given explicit consent for that provider. Otherwise our rule-based fact-locked builders and deterministic ATS engine still work.</p>
            </CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle>5. Run ATS score &amp; download</CardTitle></CardHeader>
            <CardContent className="space-y-2 text-sm text-slate-600 dark:text-slate-300">
              <p>Deterministic ATS score gives your readiness score and breakdown without spending AI credits.</p>
              <p>Before any download you tick the accuracy confirmation (“I confirm the details in this file are true and belong to me”). Free basic PDF is free on our ATS Classic clean layout; Pro styled PDF, Pro templates and DOCX use your entitlements.</p>
              <p className="text-xs text-slate-500">Once an order’s paid features are downloaded, the system records <code>downloaded_at</code> on the order — which our transparent refund policy checks.</p>
            </CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle>6. Guest → Free account keeps your drafts</CardTitle></CardHeader>
            <CardContent className="space-y-2 text-sm text-slate-600 dark:text-slate-300">
              <p>When you are ready to cloud-sync or buy a plan, sign up with email (or convert an anonymous guest session). Your drafts are carried over to your account rather than wiped.</p>
              <p>Anonymous guest sessions expire after 30 days — so if you typed as a guest and like your resume, save it to a free email account or download your basic PDF!</p>
            </CardContent>
          </Card>
        </div>

        <div className="flex flex-wrap gap-3">
          <Button asChild size="lg"><Link href="/app/new">Open editor now</Link></Button>
          <Button asChild size="lg" variant="outline"><Link href="/app?import=1">Upload an existing resume</Link></Button>
        </div>
      </div>
    </MarketingShell>
  );
}
