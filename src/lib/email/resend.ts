import 'server-only';
import { getServerEnv } from '@/lib/env';

export function isEmailConfigured(): boolean {
  return Boolean(getServerEnv().resendApiKey);
}

/**
 * Sends transactional email through Resend when RESEND_API_KEY is configured.
 * NEVER logs email HTML body (may contain personal details).
 */
export async function sendTransactionalEmail(input: {
  to: string;
  subject: string;
  text: string;
  replyTo?: string;
}): Promise<{ sent: true; providerId: string }> {
  const env = getServerEnv();
  if (!env.resendApiKey) {
    throw new Error('EMAIL_NOT_CONFIGURED');
  }
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${env.resendApiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from: env.emailFrom || 'QueensGuard.tech <no-reply@queensguard.tech>',
      to: [input.to],
      subject: input.subject.slice(0, 250),
      text: input.text,
      ...(input.replyTo ? { reply_to: input.replyTo } : {}),
    }),
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) {
    throw new Error(`EMAIL_HTTP_${res.status}`);
  }
  const data = (await res.json().catch(() => ({}))) as { id?: string };
  return { sent: true, providerId: data.id || 'unknown' };
}
