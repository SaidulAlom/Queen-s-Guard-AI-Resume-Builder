import Link from 'next/link';
import { ShieldCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ThemeToggle } from '@/components/providers';
import { MobileMenu } from '@/components/mobile-menu';
import { getPublicBusinessInfo } from '@/lib/settings';
import { getCurrentUser } from '@/lib/auth';

export async function SiteHeader() {
  const user = await getCurrentUser();
  return (
    <header className="sticky top-0 z-40 border-b border-slate-200/90 bg-white/95 backdrop-blur-sm dark:border-slate-800 dark:bg-slate-900/95">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
        <Link href="/" className="flex items-center gap-2 font-bold tracking-tight text-slate-900 dark:text-white">
          <span className="flex h-8 w-8 items-center justify-center rounded-md bg-[#1D4ED8] text-white" aria-hidden="true">
            <ShieldCheck className="h-5 w-5" />
          </span>
          <span>QueensGuard<span className="text-[#1D4ED8]">.tech</span></span>
        </Link>
        <nav aria-label="Main navigation" className="hidden items-center gap-5 text-sm font-medium text-slate-700 dark:text-slate-200 lg:flex">
          <Link href="/features" className="hover:text-[#1D4ED8]">Features</Link>
          <Link href="/templates" className="hover:text-[#1D4ED8]">Templates</Link>
          <Link href="/resume-examples" className="hover:text-[#1D4ED8]">Examples</Link>
          <Link href="/free-ats-checker" className="hover:text-[#1D4ED8]">Free ATS check</Link>
          <Link href="/pricing" className="hover:text-[#1D4ED8]">Pricing</Link>
          <Link href="/guides/fresher-resume-india" className="hover:text-[#1D4ED8]">Guides</Link>
        </nav>
        <div className="hidden items-center gap-2 lg:flex">
          <ThemeToggle />
          {user ? (
            <Button asChild size="sm" className="min-h-10">
              <Link href="/app">My resumes</Link>
            </Button>
          ) : (
            <>
              <Link href="/login" className="inline-flex h-10 items-center px-3 text-sm font-medium text-slate-700 hover:text-[#1D4ED8] dark:text-slate-200">Sign in</Link>
              <Button asChild size="sm" className="min-h-10"><Link href="/app">Create free</Link></Button>
            </>
          )}
        </div>
        <MobileMenu signedIn={Boolean(user)} />
      </div>
    </header>
  );
}

export async function SiteFooter() {
  const biz = await getPublicBusinessInfo();
  return (
    <footer className="border-t border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-950">
      <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6">
        <div className="grid gap-8 sm:grid-cols-2 md:grid-cols-4">
          <div>
            <p className="font-bold text-slate-900 dark:text-white">QueensGuard Resume AI</p>
            <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
              Tailor your real experience to the job. Fact-locked AI, honest prices in INR, and no fake claims. Operated by {biz.operator}.
            </p>
          </div>
          <div>
            <p className="text-sm font-semibold text-slate-900 dark:text-white">Product</p>
            <ul className="mt-3 space-y-2 text-sm text-slate-600 dark:text-slate-300">
              <li><Link href="/features" className="hover:text-[#1D4ED8]">Features</Link></li>
              <li><Link href="/templates" className="hover:text-[#1D4ED8]">Templates</Link></li>
              <li><Link href="/pricing" className="hover:text-[#1D4ED8]">Pricing</Link></li>
              <li><Link href="/how-it-works" className="hover:text-[#1D4ED8]">How it works</Link></li>
            </ul>
          </div>
          <div>
            <p className="text-sm font-semibold text-slate-900 dark:text-white">Free tools &amp; resources</p>
            <ul className="mt-3 space-y-2 text-sm text-slate-600 dark:text-slate-300">
              <li><Link href="/free-ats-checker" className="hover:text-[#1D4ED8]">Free ATS checker</Link></li>
              <li><Link href="/free-cover-letter-generator" className="hover:text-[#1D4ED8]">Free cover letter generator</Link></li>
              <li><Link href="/resume-examples" className="hover:text-[#1D4ED8]">Resume examples (fictional)</Link></li>
              <li><Link href="/blog" className="hover:text-[#1D4ED8]">Blog</Link></li>
              <li><Link href="/for-colleges" className="hover:text-[#1D4ED8]">For colleges</Link></li>
            </ul>
          </div>
          <div>
            <p className="text-sm font-semibold text-slate-900 dark:text-white">Support &amp; policies</p>
            <ul className="mt-3 space-y-2 text-sm text-slate-600 dark:text-slate-300">
              <li><Link href="/faq" className="hover:text-[#1D4ED8]">FAQ</Link></li>
              <li><Link href="/about" className="hover:text-[#1D4ED8]">About &amp; contact</Link></li>
              <li><Link href="/contact" className="hover:text-[#1D4ED8]">Contact support</Link></li>
              <li><Link href="/privacy" className="hover:text-[#1D4ED8]">Privacy</Link></li>
              <li><Link href="/terms" className="hover:text-[#1D4ED8]">Terms</Link></li>
              <li><Link href="/refunds" className="hover:text-[#1D4ED8]">Refunds</Link></li>
              <li><Link href="/delete-account" className="hover:text-[#1D4ED8]">Delete account</Link></li>
            </ul>
          </div>
        </div>
        <div className="mt-10 border-t border-slate-200 pt-6 text-xs leading-relaxed text-slate-500 dark:border-slate-800 dark:text-slate-400">
          <p>Operator: {biz.operator} · Launch domain: {biz.launchDomain} · Minimum age: {biz.minimumAge}+</p>
          <p className="mt-1">
            Support: <a className="underline" href={`mailto:${biz.supportEmail}`}>{biz.supportEmail}</a> · Grievance officer: <a className="underline" href={`mailto:${biz.grievanceEmail}`}>{biz.grievanceEmail}</a>
          </p>
          {biz.postalAddress ? <p className="mt-1">Address: {biz.postalAddress}</p> : <p className="mt-1">Registered postal address to be published here before payment gateway production activation.</p>}
          <p className="mt-2">© {new Date().getFullYear()} {biz.operator}. All rights reserved. AI suggestions reduce — but cannot eliminate — errors; verify your resume before sending it.</p>
        </div>
      </div>
    </footer>
  );
}
