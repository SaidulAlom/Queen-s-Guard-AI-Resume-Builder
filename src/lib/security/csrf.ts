import type { NextRequest } from 'next/server';

const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
const EXEMPT_PREFIXES = [
  '/api/webhooks/',
  '/api/internal/jobs',
];

function normalizeOrigin(originHeader: string): string | null {
  try {
    return new URL(originHeader).origin.toLowerCase();
  } catch {
    return null;
  }
}

export function hasBearerAuth(request: NextRequest | Request): boolean {
  const header = request.headers.get('authorization') ?? '';
  return header.toLowerCase().startsWith('bearer ');
}

export function isOriginAllowed(request: NextRequest | Request): { ok: boolean; reason?: string } {
  if (!MUTATING_METHODS.has(request.method.toUpperCase())) return { ok: true };
  const path = new URL(request.url).pathname;
  if (EXEMPT_PREFIXES.some((p) => path.startsWith(p))) return { ok: true };
  // Programmatic clients using Bearer tokens do not rely on ambient cookie auth.
  if (hasBearerAuth(request)) return { ok: true };

  const fetchSite = request.headers.get('sec-fetch-site');
  if (fetchSite === 'cross-site') return { ok: false, reason: 'Cross-site cookie requests are blocked.' };

  const originHeader = request.headers.get('origin');
  if (!originHeader) {
    // Same-origin form posts from modern browsers include Origin; allow null only on non-browser requests with sec-fetch-site none/same-origin.
    if (fetchSite === 'same-origin' || fetchSite === 'none') return { ok: true };
    return { ok: false, reason: 'Missing Origin header on cookie-authenticated mutation.' };
  }
  const origin = normalizeOrigin(originHeader);
  if (!origin) return { ok: false, reason: 'Invalid Origin header.' };

  const headers = request.headers;
  const host = (headers.get('x-forwarded-host') ?? headers.get('host') ?? '').split(',')[0]?.trim().toLowerCase() ?? '';
  const forwardedProto = (headers.get('x-forwarded-proto') ?? '').split(',')[0]?.trim().toLowerCase();
  let originHost = '';
  try { originHost = new URL(origin).host.toLowerCase(); } catch { originHost = ''; }

  if (host && originHost === host) return { ok: true };

  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL;
  if (siteUrl) {
    const siteOrigin = normalizeOrigin(siteUrl);
    if (siteOrigin && siteOrigin === origin) return { ok: true };
  }
  // Local development convenience when hitting localhost/127.0.0.1 interchangeably.
  if (process.env.NODE_ENV !== 'production' && originHost && host) {
    const isLocalPair =
      ['localhost:3000', '127.0.0.1:3000', 'localhost:3100', '127.0.0.1:3100'].includes(originHost) &&
      (originHost.startsWith('localhost') || originHost.startsWith('127.0.0.1')) &&
      (host.startsWith('localhost') || host.startsWith('127.0.0.1'));
    if (isLocalPair) return { ok: true };
    void forwardedProto;
  }
  return { ok: false, reason: 'Request Origin does not match application host.' };
}

export function verifyCronBearer(authHeader: string | null, expectedSecret: string): boolean {
  if (!expectedSecret) return false;
  const expected = `Bearer ${expectedSecret}`;
  const actual = authHeader ?? '';
  const a = Buffer.from(actual);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a[i]! ^ b[i]!;
  return diff === 0;
}
