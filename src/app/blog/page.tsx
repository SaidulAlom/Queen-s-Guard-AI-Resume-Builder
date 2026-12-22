import type { Metadata } from 'next';
import Link from 'next/link';
import { MarketingShell } from '@/components/public/marketing-shell';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { getArticlesByKind } from '@/lib/content/articles';
import { publicMetadata } from '@/lib/seo';

export const metadata: Metadata = publicMetadata({
  title: 'The QueensGuard Blog — Honest Career Advice for India',
  description: 'Short, honest essays on ATS scoring myths, career breaks, personal details on Indian resumes and writing achievements without inventing numbers.',
  path: '/blog',
});

const BLOG_POSTS = getArticlesByKind('Blog');
const GUIDE_COUNT = getArticlesByKind('Guide').length;

export default function BlogIndexPage() {
  return (
    <MarketingShell>
      <section className="border-b border-slate-200 bg-white py-12 dark:border-slate-800 dark:bg-slate-900">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <h1 className="text-3xl font-extrabold tracking-tight sm:text-4xl">The QueensGuard blog</h1>
          <p className="mt-3 max-w-3xl text-sm text-slate-600 dark:text-slate-300">
            Hand-written, original essays on ATS myths, career breaks, personal details on resumes and skill gaps — {BLOG_POSTS.length} posts published here. Looking for step-by-step how-to tutorials? Read our {GUIDE_COUNT} step-by-step <Link href="/guides" className="text-[#1D4ED8] underline">resume &amp; career guides</Link> ({GUIDE_COUNT} guides, {GUIDE_COUNT + BLOG_POSTS.length} original articles total).
          </p>
        </div>
      </section>
      <div className="mx-auto grid max-w-6xl gap-5 px-4 py-10 sm:grid-cols-2 sm:px-6 lg:grid-cols-3">
        {BLOG_POSTS.map((a) => (
          <Link key={a.slug} href={`/blog/${a.slug}`} className="block">
            <Card className="h-full transition hover:border-[#1D4ED8]">
              <CardContent className="space-y-3 p-5">
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                  <Badge variant={a.kind === 'Guide' ? 'default' : 'neutral'}>{a.kind}</Badge>
                  <time dateTime={a.publishedOn}>{a.publishedOn}</time>
                </div>
                <h2 className="text-lg font-bold text-slate-900 dark:text-white">{a.title}</h2>
                <p className="text-xs leading-relaxed text-slate-500">{a.description}</p>
                <p className="text-[11px] font-semibold text-[#1D4ED8]">Read on /blog/{a.slug} →</p>
              </CardContent>
            </Card>
          </Link>
        ))}
      </div>
    </MarketingShell>
  );
}
