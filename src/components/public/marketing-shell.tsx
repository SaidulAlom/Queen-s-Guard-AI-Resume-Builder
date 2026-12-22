import { SiteHeader, SiteFooter } from '@/components/site-chrome';

export function MarketingShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <a href="#main-content" className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:bg-white focus:px-4 focus:py-2">Skip to content</a>
      <SiteHeader />
      <main id="main-content" className="flex-1">{children}</main>
      <SiteFooter />
    </div>
  );
}

export function ProsePage({ title, subtitle, updated, children }: { title: string; subtitle?: string; updated?: string; children: React.ReactNode }) {
  return (
    <MarketingShell>
      <section className="border-b border-slate-200 bg-white py-10 dark:border-slate-800 dark:bg-slate-900">
        <div className="mx-auto max-w-4xl px-4 sm:px-6">
          <h1 className="text-3xl font-extrabold tracking-tight text-slate-900 sm:text-4xl dark:text-white">{title}</h1>
          {subtitle ? <p className="mt-3 text-base leading-relaxed text-slate-600 dark:text-slate-300">{subtitle}</p> : null}
          {updated ? <p className="mt-2 text-xs text-slate-500">Last updated: {updated}</p> : null}
        </div>
      </section>
      <div className="mx-auto max-w-4xl px-4 py-10 text-slate-700 sm:px-6 dark:text-slate-200">
        <div className="space-y-8 leading-relaxed [&_h2]:mb-3 [&_h2]:text-xl [&_h2]:font-bold [&_h2]:text-slate-900 [&_p]:mb-3 [&_ul]:ml-5 [&_ul]:list-disc [&_ul]:space-y-1.5 [&_ol]:ml-5 [&_ol]:list-decimal [&_ol]:space-y-1.5 [&_a]:text-[#1D4ED8] [&_a]:underline dark:[&_h2]:text-white">
          {children}
        </div>
      </div>
    </MarketingShell>
  );
}
