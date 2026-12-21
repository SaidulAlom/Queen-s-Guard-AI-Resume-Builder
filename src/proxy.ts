import { createServerClient, type CookieOptions } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import { isOriginAllowed } from '@/lib/security/csrf';

function buildCspForProxy(nonce: string): string {
  const isDev = process.env.NODE_ENV !== 'production';
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || '';
  const supabaseHost = (() => { try { return new URL(supabaseUrl).origin; } catch { return ''; } })();
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${isDev ? " 'unsafe-eval'" : ''} https://checkout.razorpay.com https://challenges.cloudflare.com`,
    "script-src-attr 'none'",
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' data: blob: ${supabaseHost}`.trim(),
    "font-src 'self' data:",
    `connect-src 'self' ${supabaseHost} ws: wss: https://checkout.razorpay.com https://api.razorpay.com https://challenges.cloudflare.com`.trim(),
    'frame-src https://api.razorpay.com https://checkout.razorpay.com https://challenges.cloudflare.com',
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "object-src 'none'",
  ].join('; ');
}

const AUTH_COOKIE_NAME = 'sb-qg-auth';

function applySecurityHeaders(response: NextResponse, csp: string, isPrivate: boolean) {
  response.headers.set('Content-Security-Policy', csp);
  response.headers.set('X-Content-Type-Options', 'nosniff');
  response.headers.set('X-Frame-Options', 'DENY');
  response.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  response.headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), browsing-topics=()');
  response.headers.set('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
  if (process.env.NODE_ENV === 'production') {
    response.headers.set('Strict-Transport-Security', 'max-age=63072000; includeSubDomains; preload');
  }
  if (isPrivate) {
    response.headers.set('Cache-Control', 'private, no-store');
  }
}

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const nonce = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16))));
  const csp = buildCspForProxy(nonce);
  const isApi = pathname.startsWith('/api/');
  const isPrivate = pathname.startsWith('/app') || pathname.startsWith('/dashboard') || pathname.startsWith('/admin');

  if (isApi) {
    const originCheck = isOriginAllowed(request);
    if (!originCheck.ok) {
      const res = NextResponse.json(
        { error: { code: 'CSRF_ORIGIN_REJECTED', message: originCheck.reason ?? 'Origin check failed.', requestId: crypto.randomUUID().slice(0, 12) } },
        { status: 403 },
      );
      applySecurityHeaders(res, buildCspForProxy(nonce), true);
      return res;
    }
  }

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set('x-nonce', nonce);
  requestHeaders.set('Content-Security-Policy', csp);
  if (isPrivate) requestHeaders.set('x-robots-tag', 'noindex, nofollow');

  let response = NextResponse.next({ request: { headers: requestHeaders } });
  if (isPrivate) response.headers.set('X-Robots-Tag', 'noindex, nofollow');

  try {
    const internalUrl = (process.env.SUPABASE_INTERNAL_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim();
    const anon = (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '').trim();
    if (internalUrl && anon) {
      const sb = createServerClient(internalUrl, anon, {
        cookieOptions: { name: AUTH_COOKIE_NAME, path: '/', sameSite: 'lax' },
        cookies: {
          getAll() {
            return request.cookies.getAll();
          },
          setAll(cookiesToSet: Array<{ name: string; value: string; options: CookieOptions }>) {
            for (const { name, value } of cookiesToSet) request.cookies.set(name, value);
            response = NextResponse.next({ request: { headers: requestHeaders } });
            if (isPrivate) response.headers.set('X-Robots-Tag', 'noindex, nofollow');
            for (const { name, value, options } of cookiesToSet) response.cookies.set(name, value, options);
          },
        },
      });
      await sb.auth.getUser();
    }
  } catch {
    // Public pages must continue rendering if auth is momentarily unavailable.
  }

  applySecurityHeaders(response, csp, isPrivate || isApi);
  return response;
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|fonts/|robots.txt|sitemap.xml).*)',
  ],
};
