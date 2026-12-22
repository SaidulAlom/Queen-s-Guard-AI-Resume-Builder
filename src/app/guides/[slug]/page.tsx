import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { ArticleBody } from '@/components/public/article-body';
import { getArticleBySlug } from '@/lib/content/articles';
import { publicMetadata } from '@/lib/seo';

export const dynamic = 'force-dynamic';

export function generateStaticParams() {
  // Pre-render guide paths; article body component checks kind/slug existence at render time too.
  return [];
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const a = getArticleBySlug(slug);
  if (!a || a.kind !== 'Guide') return { title: 'Guide not found', robots: { index: false, follow: true } };
  return publicMetadata({ title: a.title, description: a.description, path: `/guides/${a.slug}` });
}

export default async function GuidePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const a = getArticleBySlug(slug);
  if (!a || a.kind !== 'Guide') notFound();
  return <ArticleBody article={a} />;
}
