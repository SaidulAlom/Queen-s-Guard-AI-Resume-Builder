import type { Metadata } from 'next';
import { getPublicEnv } from '@/lib/env';

export const BRAND_NAME = 'QueensGuard Resume';
export const HERO_ANCHOR = 'Tailor your real experience to the job... No invented claims. Pay once if you want.';

export function getSiteOrigin(): string {
  const fallback = getPublicEnv().siteUrl;
  return fallback.startsWith('http') ? fallback : 'http://localhost:3000';
}

/** Canonical origin used in metadata, OpenGraph, sitemap and JSON-LD (NEXT_PUBLIC_SITE_URL; set to https://resume.queensguard.tech in production). */
export function canonicalBaseUrl(): string {
  return getSiteOrigin().replace(/\/+$/, '');
}

export function publicMetadata(input: { title: string; description: string; path: string; noIndex?: boolean; keywords?: string[] }): Metadata {
  const base = canonicalBaseUrl();
  const url = `${base}${input.path.startsWith('/') ? input.path : '/' + input.path}`;
  return {
    title: input.title,
    description: input.description,
    keywords: input.keywords ?? [
      'resume builder India', 'ATS friendly resume India', 'tailor resume to job description',
      'free resume maker India', 'honest resume AI', 'QueensGuard',
    ],
    alternates: { canonical: url },
    openGraph: {
      type: 'website',
      siteName: BRAND_NAME,
      locale: 'en_IN',
      url,
      title: input.title,
      description: input.description,
    },
    twitter: { card: 'summary', title: input.title, description: input.description },
    robots: input.noIndex ? { index: false, follow: true } : { index: true, follow: true },
  };
}

/** Safe JSON-LD helper — escapes '<' so embedded strings cannot close a script tag. */
export function jsonLdString(data: Record<string, unknown>): string {
  return JSON.stringify(data).replace(/</g, '\\u003c');
}
