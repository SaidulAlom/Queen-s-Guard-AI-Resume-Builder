import type { MetadataRoute } from 'next';
import { canonicalBaseUrl } from '@/lib/seo';

export default function robots(): MetadataRoute.Robots {
  const base = canonicalBaseUrl();
  return {
    rules: [
      {
        userAgent: '*',
        allow: '/',
        disallow: ['/admin', '/admin/', '/app/', '/api/', '/dashboard', '/dashboard/', '/auth/', '/org'],
      },
    ],
    sitemap: `${base}/sitemap.xml`,
    host: base,
  };
}
