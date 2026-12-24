import Link from 'next/link';
import { ShieldCheck } from 'lucide-react';
import { getCurrentUser } from '@/lib/auth';
import { createAdminSupabaseClient } from '@/lib/supabase/server';
import { ThemeToggle } from '@/components/providers';

export const metadata = {
  robots: { index: false, follow: false },
};

const navItems = [
  { href: '/app', label: 'Resumes' },
  { href: '/app/cover-letters', label: 'Cover letters' },
  { href: '/app/tools', label: 'Career tools' },
  { href: '/app/billing', label: 'Billing' },
  { href: '/app/referrals', label: 'Referrals' },
  { href: '/app/settings', label: 'Settings' },
];

export default async function AppSectionLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  let isAdmin = false;
  if (user) {
    try {
      const { data } = await createAdminSupabaseClient().from('user_roles').select('role').eq('user_id', user.id).eq('role', 'admin').limit(1);
      isAdmin = Boolean(data && data.length > 0);
    } catch { isAdmin = false; }
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <header className="border-b border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="mx-auto max-w-7xl px-4 py-3 sm:px-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Link href="/app" className="flex items-center gap-2 font-bold tracking-tight">
              <span className="flex h-8 w-8 items-center justify-center rounded-md bg-[#1D4ED8] text-white"><ShieldCheck className="h-5 w-5" /></span>
              <span>QueensGuard<span className="text-[#1D4ED8]">.tech</span></span>
            </Link>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <ThemeToggle />
              {isAdmin ? <Link href="/admin" className="rounded-md border border-blue-200 bg-blue-50 px-2.5 py-2 font-semibold text-blue-800 dark:border-blue-800 dark:bg-blue-950 dark:text-blue-100">Admin</Link> : null}
              <Link href="/pricing" className="rounded-md px-2.5 py-2 font-medium text-slate-600 hover:text-[#1D4ED8] dark:text-slate-300">Pricing</Link>
              {user ? (
                <Link href={user.isAnonymous ? '/app/settings' : '/app/settings'} className="max-w-[150px] truncate rounded-md bg-slate-100 px-2.5 py-2 font-medium sm:max-w-[220px] dark:bg-slate-800">
                  {user.isAnonymous ? 'Guest session' : (user.email || user.name)}
                </Link>
              ) : (
                <Link href="/login" className="rounded-md px-2.5 py-2 font-semibold text-[#1D4ED8]">Sign in</Link>
              )}
            </div>
          </div>
          <nav aria-label="Workspace navigation" className="mt-3 flex flex-wrap gap-1">
            {navItems.map((n) => (
              <Link key={n.href} href={n.href} className="inline-flex min-h-10 items-center rounded-md px-2.5 py-1.5 text-sm font-medium text-slate-700 hover:bg-blue-50 hover:text-[#1D4ED8] sm:px-3 sm:py-2 dark:text-slate-200 dark:hover:bg-slate-800">
                {n.label}
              </Link>
            ))}
          </nav>
        </div>
      </header>
      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6">{children}</main>
      <footer className="mx-auto max-w-7xl px-4 pb-8 text-xs text-slate-500 sm:px-6">
        <p>Fact-locked editor · Your free resume PDF stays free on the basic layout · <Link href="/faq" className="underline">FAQ</Link> · <Link href="/privacy" className="underline">Privacy</Link></p>
      </footer>
    </div>
  );
}
