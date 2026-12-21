import { cookies } from 'next/headers';
import { createServerClient, type CookieOptions } from '@supabase/ssr';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { getPublicEnv, getServerEnv } from '@/lib/env';

export const AUTH_COOKIE_NAME = 'sb-qg-auth';
const baseCookieOptions = { path: '/', sameSite: 'lax' as const, name: AUTH_COOKIE_NAME };

function serverSupabaseUrl(): string {
  const env = getServerEnv();
  const pub = getPublicEnv().supabaseUrl;
  const target = env.supabaseInternalUrl || env.supabaseUrl || pub;
  if (!target) throw new Error('Supabase URL is not configured.');
  return target;
}

function wrapFetchToInternal(): typeof fetch | undefined {
  const env = getServerEnv();
  const pub = env.supabaseUrl || getPublicEnv().supabaseUrl;
  const internal = env.supabaseInternalUrl;
  if (!internal || internal === pub) return undefined;
  return (async (input: RequestInfo | URL, init?: RequestInit) => {
    const raw = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    const rewritten = raw.startsWith(pub) ? internal + raw.slice(pub.length) : raw;
    return fetch(rewritten, init);
  }) as typeof fetch;
}

export async function createServerSupabaseClient() {
  const store = await cookies();
  const env = getServerEnv();
  const url = serverSupabaseUrl();
  const anon = env.supabaseAnonKey || getPublicEnv().supabaseAnonKey;
  return createServerClient(url, anon, {
    cookieOptions: { ...baseCookieOptions },
    cookies: {
      getAll() {
        return store.getAll();
      },
      setAll(cookiesToSet: Array<{ name: string; value: string; options: CookieOptions }>) {
        try {
          for (const { name, value, options } of cookiesToSet) store.set(name, value, options);
        } catch {
          // Read-only context (e.g. Server Component during render). Proxy refreshes cookies on responses.
        }
      },
    },
    global: { fetch: wrapFetchToInternal() },
    auth: { persistSession: true, autoRefreshToken: false, detectSessionInUrl: false },
  });
}

// Lazily cached admin client — never throws on import and never touches request cookies.
let cachedAdmin: SupabaseClient | null = null;

export function createAdminSupabaseClient(): SupabaseClient {
  const env = getServerEnv();
  const url = env.supabaseInternalUrl || env.supabaseUrl || getPublicEnv().supabaseUrl;
  if (!env.supabaseServiceRoleKey || !url) {
    throw new Error('SUPABASE_SERVICE_ROLE_KEY is not configured on the server.');
  }
  if (!cachedAdmin) {
    cachedAdmin = createClient(url, env.supabaseServiceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { fetch: wrapFetchToInternal() },
    });
  }
  return cachedAdmin;
}
