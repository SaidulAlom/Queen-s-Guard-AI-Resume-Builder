'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Menu, X } from 'lucide-react';
import { ThemeToggle } from '@/components/providers';

export function MobileMenu({ signedIn }: { signedIn: boolean }) {
  const [open, setOpen] = useState(false);
  const links = [
    { href: '/features', label: 'Features' },
    { href: '/templates', label: 'Templates' },
    { href: '/resume-examples', label: 'Resume examples' },
    { href: '/free-ats-checker', label: 'Free ATS checker' },
    { href: '/free-cover-letter-generator', label: 'Free cover letter' },
    { href: '/pricing', label: 'Pricing' },
    { href: '/guides/fresher-resume-india', label: 'Guides' },
    { href: '/faq', label: 'FAQ' },
    { href: '/contact', label: 'Contact' },
  ];
  return (
    <div className="lg:hidden">
      <div className="flex items-center gap-2">
        <ThemeToggle />
        <button type="button" className="inline-flex h-11 w-11 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-800 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100" aria-expanded={open} aria-controls="mobile-nav-panel" aria-label={open ? 'Close menu' : 'Open menu'} onClick={() => setOpen((v) => !v)}>
          {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </div>
      {open ? (
        <nav id="mobile-nav-panel" aria-label="Mobile navigation" className="absolute inset-x-0 top-16 border-b border-slate-200 bg-white p-4 shadow-md dark:border-slate-700 dark:bg-slate-900">
          <ul className="grid gap-1">
            {links.map((l) => (
              <li key={l.href}>
                <Link href={l.href} onClick={() => setOpen(false)} className="flex min-h-11 items-center rounded-md px-3 text-sm font-medium text-slate-800 hover:bg-slate-100 dark:text-slate-100 dark:hover:bg-slate-800">
                  {l.label}
                </Link>
              </li>
            ))}
          </ul>
          <div className="mt-3 grid gap-2 border-t border-slate-200 pt-3 dark:border-slate-700">
            <Link href={signedIn ? '/app' : '/login'} onClick={() => setOpen(false)} className="flex min-h-11 items-center justify-center rounded-lg bg-[#1D4ED8] px-4 text-sm font-semibold text-white">
              {signedIn ? 'Open my dashboard' : 'Sign in'}
            </Link>
            {!signedIn ? (
              <Link href="/signup" onClick={() => setOpen(false)} className="flex min-h-11 items-center justify-center rounded-lg border border-slate-300 px-4 text-sm font-medium dark:border-slate-600">
                Create free account
              </Link>
            ) : null}
          </div>
        </nav>
      ) : null}
    </div>
  );
}
