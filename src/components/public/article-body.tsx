import Link from 'next/link';
import { MarketingShell } from '@/components/public/marketing-shell';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { POLICY_REVIEW_NOTE, getArticleBySlug, type Article } from '@/lib/content/articles';
import { canonicalBaseUrl, jsonLdString } from '@/lib/seo';

export function ArticleBody({ article }: { article: Article }) {
  const prefix = article.kind === 'Guide' ? '/guides/' : '/blog/';
  const related = article.relatedSlugs.map((s) => getArticleBySlug(s)).filter((x): x is Article => Boolean(x));
  const ld = {
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline: article.title,
    description: article.description,
    datePublished: article.publishedOn,
    dateModified: article.publishedOn,
    author: { '@type': 'Organization', name: 'QueensGuard Editorial Team' },
    publisher: { '@type': 'Organization', name: 'QueensGuard.tech' },
    mainEntityOfPage: `${canonicalBaseUrl()}${prefix}${article.slug}`,
  };

  const crumbLd = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: `${canonicalBaseUrl()}/` },
      { '@type': 'ListItem', position: 2, name: article.kind === 'Guide' ? 'Guides' : 'Blog', item: `${canonicalBaseUrl()}${article.kind === 'Guide' ? '/guides' : '/blog'}` },
      { '@type': 'ListItem', position: 3, name: article.title, item: `${canonicalBaseUrl()}${prefix}${article.slug}` },
    ],
  };

  return (
    <MarketingShell>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdString(ld) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdString(crumbLd) }} />
      <article className="bg-white py-12 dark:bg-slate-950">
        <div className="mx-auto max-w-3xl px-4 sm:px-6">
          <nav aria-label="Breadcrumb" className="mb-5 text-xs text-slate-500">
            <Link href="/" className="underline">Home</Link> / <Link href={article.kind === 'Guide' ? '/guides' : '/blog'} className="underline">{article.kind === 'Guide' ? 'Guides' : 'Blog'}</Link>
          </nav>
          <div className="mb-3 flex flex-wrap items-center gap-2 text-xs text-slate-500">
            <Badge variant="default">{article.kind}</Badge>
            <time dateTime={article.publishedOn}>{article.publishedOn}</time>
            <span>· {article.readMinutes} min read</span>
            {article.tags.map((t) => <Badge key={t} variant="outline">{t}</Badge>)}
          </div>
          <h1 className="text-3xl font-extrabold leading-tight tracking-tight text-slate-900 sm:text-4xl dark:text-white">{article.title}</h1>
          <p className="mt-4 text-lg text-slate-600 dark:text-slate-300">{article.description}</p>

          <div className="mt-10 space-y-8">
            {article.sections.map((sec) => (
              <section key={sec.heading}>
                <h2 className="mb-3 text-xl font-bold text-slate-900 dark:text-white">{sec.heading}</h2>
                {(sec.paragraphs ?? []).map((p, i) => (
                  <p key={i} className="mb-3 leading-relaxed text-slate-700 dark:text-slate-200">{p}</p>
                ))}
                {sec.bullets?.length ? (
                  <ul className="ml-5 mt-3 list-disc space-y-2 text-slate-700 dark:text-slate-200">
                    {sec.bullets.map((b) => <li key={b}>{b}</li>)}
                  </ul>
                ) : null}
              </section>
            ))}
          </div>

          <div className="mt-10 rounded-xl bg-slate-50 p-4 text-xs text-slate-500 dark:bg-slate-900 dark:text-slate-400">
            <strong>Editorial note:</strong> {POLICY_REVIEW_NOTE}
          </div>

          <div className="mt-10 rounded-2xl bg-blue-50 p-6 dark:bg-blue-950/30">
            <h2 className="text-lg font-bold">Put this into practice on your own resume</h2>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">Start free — no account needed to type, free basic PDF download on our clean layout.</p>
            <div className="mt-4 flex flex-wrap gap-3">
              <Button asChild><Link href="/app/new?flow=fresher">Start a resume free</Link></Button>
              <Button asChild variant="outline"><Link href="/free-ats-checker">Check ATS score free</Link></Button>
            </div>
          </div>

          {related.length ? (
            <div className="mt-10 border-t border-slate-200 pt-6 dark:border-slate-800">
              <h2 className="mb-3 text-sm font-bold uppercase tracking-wide text-slate-500">Keep reading</h2>
              <ul className="space-y-2 text-sm">
                {related.map((r) => (
                  <li key={r.slug}>
                    <Link href={`${r.kind === 'Guide' ? '/guides/' : '/blog/'}${r.slug}`} className="font-medium text-[#1D4ED8] underline">{r.title}</Link>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      </article>
    </MarketingShell>
  );
}
