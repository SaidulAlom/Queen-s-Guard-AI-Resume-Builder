import 'server-only';
import { createClient } from '@supabase/supabase-js';
import { getServerEnv } from '@/lib/env';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { ApiError } from '@/lib/api';
import type { AppUser } from '@/lib/auth';

const REAUTH_WINDOW_MS = 10 * 60 * 1000; // 10 minutes recent-auth window

/**
 * Verifies recent authentication for sensitive actions (account deletion, full data export).
 * Pass `password` (checked against Supabase Auth with a non-persistent client so cookies are untouched),
 * or rely on a sign-in performed within the last 10 minutes (`last_sign_in_at` from a token verified by Supabase Auth).
 */
export async function requireRecentReauth(user: AppUser, opts: { password?: string | null } = {}): Promise<void> {
  if (opts.password && opts.password.trim().length > 0) {
    if (!user.email) {
      throw new ApiError('REAUTH_PASSWORD_UNAVAILABLE', 'This account does not have an email/password login. Sign out and sign back in with your provider to confirm.', 403);
    }
    const env = getServerEnv();
    const fresh = createClient(env.supabaseInternalUrl || env.supabaseUrl, env.supabaseAnonKey, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    });
    const { data, error } = await fresh.auth.signInWithPassword({ email: user.email, password: opts.password });
    if (error || !data?.user || data.user.id !== user.id) {
      throw new ApiError('REAUTH_FAILED', 'That password didn’t match this account. Please try again — nothing was changed.', 403);
    }
    return;
  }

  // Fall back to recent sign-in check using a Supabase-Auth server-verified lookup.
  // Never call auth.getSession() or decode a cookie JWT: sb.auth.getUser() goes to
  // Supabase Auth with the session token and returns the verified user record.
  try {
    const sb = await createServerSupabaseClient();
    const { data: userData, error } = await sb.auth.getUser();
    if (!error && userData?.user && userData.user.id === user.id) {
      const lastSignInMs = userData.user.last_sign_in_at ? Date.parse(userData.user.last_sign_in_at) : NaN;
      if (Number.isFinite(lastSignInMs) && lastSignInMs >= Date.now() - REAUTH_WINDOW_MS) return;
    }
  } catch {
    // Verification errors fall through to the structured REAUTH_REQUIRED response below.
  }

  throw new ApiError(
    'REAUTH_REQUIRED',
    user.isAnonymous ? 'Please confirm password to verify it is you.' : 'For your security, please confirm your password (or sign in again within the last 10 minutes) before doing this.',
    403,
  );
}
