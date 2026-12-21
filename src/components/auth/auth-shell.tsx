import Link from 'next/link';
import type { ReactNode } from 'react';
import { ShieldCheck, ArrowLeft } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

export function AuthShell({ title, description, children, footer }: { title: string; description: string; children: ReactNode; footer?: ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col bg-slate-50 dark:bg-slate-950">
      <header className="mx-auto flex w-full max-w-5xl items-center justify-between px-4 py-5">
        <Link href="/" className="flex items-center gap-2 font-bold text-slate-900 dark:text-white">
          <ShieldCheck className="h-6 w-6 text-[#1D4ED8]" /> QueensGuard.tech
        </Link>
        <Link href="/" className="inline-flex min-h-11 items-center gap-1.5 text-sm text-slate-600 hover:text-[#1D4ED8] dark:text-slate-300">
          <ArrowLeft className="h-4 w-4" /> Back to site
        </Link>
      </header>
      <main className="flex flex-1 items-center justify-center px-4 pb-12 pt-2">
        <div className="w-full max-w-md">
          <Card>
            <CardHeader>
              <CardTitle className="text-2xl">{title}</CardTitle>
              <CardDescription>{description}</CardDescription>
            </CardHeader>
            <CardContent>{children}</CardContent>
          </Card>
          {footer ? <div className="mt-4 text-center text-xs text-slate-500 dark:text-slate-400">{footer}</div> : null}
        </div>
      </main>
    </div>
  );
}
