import 'server-only';

const VERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';

export async function verifyTurnstileToken(token: string | undefined | null, ip?: string): Promise<{ ok: boolean; configured: boolean; message?: string }> {
  const secret = (process.env.TURNSTILE_SECRET_KEY ?? '').trim();
  if (!secret) return { ok: true, configured: false }; // Integration disabled until keys are set; documented.
  if (!token || token.trim().length < 10) return { ok: false, configured: true, message: 'Complete the security check before continuing.' };
  try {
    const params = new URLSearchParams({ secret, response: token });
    if (ip && ip !== 'unknown') params.set('remoteip', ip);
    const res = await fetch(VERIFY_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: params.toString(),
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) return { ok: false, configured: true, message: 'Security check is temporarily unavailable. Please try again.' };
    const json = (await res.json()) as { success?: boolean };
    return { ok: Boolean(json.success), configured: true, ...(json.success ? {} : { message: 'Security check failed. Please refresh the page and try again.' }) };
  } catch {
    return { ok: false, configured: true, message: 'Could not reach the security check. Please try again.' };
  }
}
