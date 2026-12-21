import { NextResponse } from 'next/server';
import type { EmailOtpType } from '@supabase/supabase-js';
import { createServerSupabaseClient } from '@/lib/supabase/server';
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

export async function GET(request: Request) {
  const url = new URL(request.url);
  const origin = publicOrigin(request);
  const next = safeNextPath(url.searchParams.get('next'), '/app');
  const code = url.searchParams.get('code');
  const tokenHash = url.searchParams.get('token_hash');
  const typeParam = url.searchParams.get('type') ?? '';

  const sb = await createServerSupabaseClient();
  if (code) {
    const { error } = await sb.auth.exchangeCodeForSession(code);
    if (!error) return NextResponse.redirect(new URL(next, origin));
  } else if (tokenHash) {
    const allowed: EmailOtpType[] = ['signup', 'recovery', 'invite', 'magiclink', 'email', 'email_change'];
    const otpType = (allowed.includes(typeParam as EmailOtpType) ? typeParam : 'email') as EmailOtpType;
    const { error } = await sb.auth.verifyOtp({ token_hash: tokenHash, type: otpType });
    if (!error) return NextResponse.redirect(new URL(next, origin));
  }

  const target = next === '/reset-password' ? '/forgot-password?expired=1' : `/login?auth=link_expired`;
  return NextResponse.redirect(new URL(target, origin));
}
