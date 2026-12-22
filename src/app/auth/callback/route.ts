import { NextResponse, type NextRequest } from 'next/server';
import { createServerClient, type CookieOptions } from '@supabase/ssr';
import type { EmailOtpType } from '@supabase/supabase-js';
import { createAdminSupabaseClient } from '@/lib/supabase/server';
import { getServerEnv, getPublicEnv } from '@/lib/env';
import { POLICY_VERSION } from '@/lib/legal';
import { safeNextPath } from '@/lib/utils';

export const dynamic = 'force-dynamic';

function publicOrigin(request: Request): string {
  const h = request.headers;
  const xfHost = h.get('x-forwarded-host');
  const host = xfHost ?? h.get('host');
  const proto = h.get('x-forwarded-proto') ?? new URL(request.url).protocol.replace(':', '');
  if (host) return `${proto}://${host}`;
  return new URL(request.url).origin;
}

export async function GET(request: NextRequest) {
  const url = new URL(request.url);
  const origin = publicOrigin(request);
  const next = safeNextPath(url.searchParams.get('next'), '/app');
  const code = url.searchParams.get('code');
  const tokenHash = url.searchParams.get('token_hash');
  const typeParam = url.searchParams.get('type') ?? '';
  const flow = url.searchParams.get('flow') ?? '';
  const oauthError = url.searchParams.get('error');

  const redirectTo = (target: string) => NextResponse.redirect(new URL(target, origin));

  // OAuth providers (Google, etc.) return ?error=...&error_description=... to redirect_to when the user cancels or provider fails.
  if (oauthError && !code) {
    return redirectTo(oauthError === 'access_denied' ? '/login?auth=google_cancelled' : '/login?auth=google_error');
  }

  const env = getServerEnv();
  const supabaseUrl = env.supabaseInternalUrl || env.supabaseUrl || getPublicEnv().supabaseUrl;
  const anon = env.supabaseAnonKey || getPublicEnv().supabaseAnonKey;
  const pendingCookies: Array<{ name: string; value: string; options: CookieOptions }> = [];

  const sb = createServerClient(supabaseUrl, anon, {
    cookieOptions: { path: '/', sameSite: 'lax', name: 'sb-qg-auth' },
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet: Array<{ name: string; value: string; options: CookieOptions }>) {
        pendingCookies.push(...cookiesToSet);
      },
    },
    auth: { persistSession: true, autoRefreshToken: false, detectSessionInUrl: false },
  });

  // Always attach session + code-verifier cookies explicitly to the redirect response we return.
  const respond = (target: string) => {
    const res = redirectTo(target);
    for (const { name, value, options } of pendingCookies) {
      res.cookies.set(name, value, options);
    }
    return res;
  };

  async function recordTermsAcceptance(userId: string): Promise<void> {
    const admin = createAdminSupabaseClient();
    await admin.from('profiles').update({ age_confirmed: true, updated_at: new Date().toISOString() }).eq('user_id', userId);
    const { data: existing } = await admin
      .from('consents')
      .select('id')
      .eq('user_id', userId)
      .eq('purpose', 'terms_acceptance')
      .is('withdrawn_at', null)
      .limit(1);
    if (!existing || existing.length === 0) {
      await admin.from('consents').insert({
        user_id: userId,
        purpose: 'terms_acceptance',
        provider: null,
        policy_version: POLICY_VERSION,
        metadata: { source: 'google_oauth_attested_signup' },
      });
    }
  }

  if (code) {
    const { data, error } = await sb.auth.exchangeCodeForSession(code);
    if (!error && data?.user) {
      if (flow === 'signup' || flow === 'login') {
        if (!data.user.is_anonymous) {
          try {
            const admin = createAdminSupabaseClient();
            const { data: profile } = await admin
              .from('profiles')
              .select('age_confirmed')
              .eq('user_id', data.user.id)
              .maybeSingle();

            if (flow === 'signup') {
              // User explicitly ticked the 18+ / Terms checkbox on /signup before GoogleButton allowed redirect.
              await recordTermsAcceptance(data.user.id);
              return respond(next);
            }
            if (profile?.age_confirmed) {
              // Returning user who already confirmed 18+.
              return respond(next);
            }
            // Brand-new Google user who clicked from /login: never fabricate 18+ consent — ask explicitly.
            return respond(`/complete-profile?next=${encodeURIComponent(next)}`);
          } catch {
            // Profile bookkeeping hiccup must never lose a valid session; send to explicit consent screen if needed.
            if (flow === 'login') return respond(`/complete-profile?next=${encodeURIComponent(next)}`);
            return respond(next);
          }
        }
      }
      return respond(next);
    }
  } else if (tokenHash) {
    const allowed: EmailOtpType[] = ['signup', 'recovery', 'invite', 'magiclink', 'email', 'email_change'];
    const otpType = (allowed.includes(typeParam as EmailOtpType) ? typeParam : 'email') as EmailOtpType;
    const { error } = await sb.auth.verifyOtp({ token_hash: tokenHash, type: otpType });
    if (!error) return respond(next);
  }

  const target = next === '/reset-password' ? '/forgot-password?expired=1' : `/login?auth=${flow === 'login' || flow === 'signup' ? 'google_error' : 'link_expired'}`;
  return respond(target);
}
