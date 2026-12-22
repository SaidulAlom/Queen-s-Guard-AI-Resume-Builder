import type { Metadata } from 'next';
import Link from 'next/link';
import { MarketingShell } from '@/components/public/marketing-shell';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { getArticlesByKind } from '@/lib/content/articles';

const GUIDES = getArticlesByKind('Guide');
const BLOG_COUNT = getArticlesByKind('Blog').length;
import { publicMetadata } from '@/lib/seo';

export const metadata: Metadata = publicMetadata({
  title: 'Resume & Job Search Guides for India — Practical, Original Advice',
  description: 'Hand-written, original guides for fresher resumes in India, career switches, truthful cover letters and ATS-friendly formats — with no fake success stories.',
  path: '/guides',
});

export default function GuidesIndexPage() {
  return (
    <MarketingShell>
      <section className="border-b border-slate-200 bg-white py-12 dark:border-slate-800 dark:bg-slate-900">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <h1 className="text-3xl font-extrabold tracking-tight sm:text-4xl">Practical guides for Indian job seekers</h1>
          <p className="mt-3 max-w-3xl text-sm text-slate-600 dark:text-slate-300">
            Every article below is written by our team for India’s job market ({GUIDES.length + BLOG_COUNT} original articles in total — {GUIDES.length} step-by-step guides here plus {BLOG_COUNT} essays in <Link href="/blog" className="text-[#1D4ED8] underline">our Blog</Link>). No filler, no fake success stories.
          </p>
        </div>
      </section>
      <div className="mx-auto grid max-w-6xl gap-5 px-4 py-10 sm:grid-cols-2 sm:px-6 lg:grid-cols-3">
        {GUIDES.map((a) => (
          <Link key={a.slug} href={`/guides/${a.slug}`} className="block">
            <Card className="h-full transition hover:border-[#1D4ED8]">
              <CardContent className="space-y-3 p-5">
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                  <Badge variant={a.kind === 'Guide' ? 'default' : 'neutral'}>Guide</Badge>
                  <span>{a.readMinutes} min read</span>
                </div>
                <h2 className="text-lg font-bold text-slate-900 dark:text-white">{a.title}</h2>
                <p className="text-xs leading-relaxed text-slate-500">{a.description}</p>
              </CardContent>
            </Card>
          </Link>
        ))}
      </div>
    </MarketingShell>
  );
}
