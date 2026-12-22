import type { MetadataRoute } from 'next';
import { canonicalBaseUrl } from '@/lib/seo';
import { getTemplatesFromDb } from '@/lib/settings';
import { ARTICLES } from '@/lib/content/articles';
import { FICTIONAL_EXAMPLES } from '@/lib/content/examples';

export const dynamic = 'force-dynamic';

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = canonicalBaseUrl();
  const templates = await getTemplatesFromDb(false);
  const now = new Date();

  const staticPaths = [
    '', '/pricing', '/features', '/how-it-works', '/about', '/templates', '/resume-examples',
    '/free-ats-checker', '/free-cover-letter-generator', '/for-colleges', '/faq', '/contact',
    '/guides', '/blog',
    '/privacy', '/terms', '/refunds', '/delete-account',
  ];

  return [
    ...staticPaths.map((p) => ({ url: `${base}${p || '/'}`, lastModified: now, changeFrequency: (p === '' ? 'daily' : 'weekly') as 'daily' | 'weekly', priority: p === '' ? 1 : 0.7 })),
    ...templates.filter((t) => t.active).map((t) => ({ url: `${base}/templates/${encodeURIComponent(t.slug)}`, lastModified: now, changeFrequency: 'monthly' as const, priority: 0.7 })),
    ...FICTIONAL_EXAMPLES.map((e) => ({ url: `${base}/resume-examples/${encodeURIComponent(e.slug)}`, lastModified: now, changeFrequency: 'monthly' as const, priority: 0.75 })),
    ...ARTICLES.map((a) => ({ url: `${base}${a.kind === 'Guide' ? '/guides/' : '/blog/'}${encodeURIComponent(a.slug)}`, lastModified: new Date(`${a.publishedOn}T00:00:00Z`), changeFrequency: 'monthly' as const, priority: 0.7 })),
  ];
}
