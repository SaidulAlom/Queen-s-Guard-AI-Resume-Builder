import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { ArticleBody } from '@/components/public/article-body';
import { getArticleBySlug } from '@/lib/content/articles';
import { publicMetadata } from '@/lib/seo';

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const a = getArticleBySlug(slug);
  if (!a || a.kind !== 'Blog') return { title: 'Article not found', robots: { index: false, follow: true } };
  return publicMetadata({ title: a.title, description: a.description, path: `/blog/${a.slug}` });
}

export default async function BlogPostPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const a = getArticleBySlug(slug);
  if (!a || a.kind !== 'Blog') notFound();
  return <ArticleBody article={a} />;
}
