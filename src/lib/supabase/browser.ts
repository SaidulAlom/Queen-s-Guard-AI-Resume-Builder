'use client';

import { createBrowserClient } from '@supabase/ssr';
import type { SupabaseClient } from '@supabase/supabase-js';

const COOKIE_NAME = 'sb-qg-auth';
let client: SupabaseClient | null = null;

export function getBrowserSupabaseUrl(): string {
  const proxy = process.env.NEXT_PUBLIC_SUPABASE_PROXY === 'true';
  const baseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || 'http://127.0.0.1:54321';
  if (proxy) {
    const origin = typeof window !== 'undefined' ? window.location.origin : process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000';
    return `${origin.replace(/\/$/, '')}/supabase`;
  }
  return baseUrl;
}

export function getBrowserSupabase(): SupabaseClient {
  if (client) return client;
  const url = getBrowserSupabaseUrl();
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? '';
  client = createBrowserClient(url, anon, {
    cookieOptions: { name: COOKIE_NAME, path: '/', sameSite: 'lax' },
    auth: {
      flowType: 'pkce',
      autoRefreshToken: true,
      persistSession: true,
      detectSessionInUrl: true,
    },
    global: {
      fetch: async (input, init) => {
        return fetch(input, { ...init, credentials: 'include' });
      },
    },
  });
  return client;
}
