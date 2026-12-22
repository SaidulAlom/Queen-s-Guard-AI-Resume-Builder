import Link from 'next/link';
import type { Metadata } from 'next';
import { MarketingShell } from '@/components/public/marketing-shell';
import { Button } from '@/components/ui/button';

export const metadata: Metadata = {
  title: 'Page not found (404)',
  robots: { index: false, follow: true },
};

export default function NotFound() {
  return (
    <MarketingShell>
      <div className="mx-auto max-w-xl px-4 py-24 text-center">
        <p className="text-5xl font-extrabold text-[#1D4ED8]">404</p>
        <h1 className="mt-4 text-2xl font-bold">We couldn’t find that page</h1>
        <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">The link may be old, or that slug isn’t one of our published pages. Try one of the real pages below:</p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <Button asChild><Link href="/">Home</Link></Button>
          <Button asChild variant="outline"><Link href="/app/new">Build a resume</Link></Button>
          <Button asChild variant="outline"><Link href="/templates">Templates</Link></Button>
          <Button asChild variant="outline"><Link href="/guides">Guides</Link></Button>
          <Button asChild variant="outline"><Link href="/pricing">Pricing</Link></Button>
          <Button asChild variant="outline"><Link href="/contact">Contact</Link></Button>
        </div>
      </div>
    </MarketingShell>
  );
}
