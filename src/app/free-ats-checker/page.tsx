import type { Metadata } from 'next';
import Link from 'next/link';
import { MarketingShell } from '@/components/public/marketing-shell';
import { PublicAtsChecker } from '@/components/public/public-tools';
import { ATS_DISCLAIMER } from '@/features/ats/scoring';
import { publicMetadata } from '@/lib/seo';

export const metadata: Metadata = publicMetadata({
  title: 'Free ATS Score Checker for Resumes — No Sign-up Needed',
  description: 'Free resume ATS readiness check for job seekers in India. Upload PDF/DOCX or paste text — 1 check per day per network, top 3 honest fixes, deterministic scoring.',
  path: '/free-ats-checker',
});

export default function FreeAtsCheckerPage() {
  return (
    <MarketingShell>
      <section className="border-b border-slate-200 bg-white py-12 dark:border-slate-800 dark:bg-slate-900">
        <div className="mx-auto max-w-4xl px-4 sm:px-6">
          <h1 className="text-3xl font-extrabold tracking-tight sm:text-4xl">Free ATS score checker</h1>
          <p className="mt-3 text-base text-slate-600 dark:text-slate-300">
            Check how readable and complete your resume looks to automated screeners and recruiters. Run by our deterministic scoring code on your server — 0 AI credits, no sign-up needed to try once a day.
          </p>
          <p className="mt-3 rounded-lg bg-amber-50 p-3 text-xs font-medium text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">{ATS_DISCLAIMER}</p>
        </div>
      </section>
      <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6">
        <PublicAtsChecker />
        <div className="mt-10 rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
          <h2 className="mb-2 font-semibold text-slate-900 dark:text-white">Want the full 6-part breakdown and section-by-section fixes?</h2>
          <p>Create a free account (15 one-time light AI credits, 1 active resume, 3 free ATS templates) or continue straight into the free editor. <Link href="/app/new" className="font-semibold text-[#1D4ED8] underline">Open the free editor</Link> or <Link href="/blog/ats-score-explained-honestly" className="font-semibold text-[#1D4ED8] underline">read how our ATS score works</Link>.</p>
        </div>
      </div>
    </MarketingShell>
  );
}
