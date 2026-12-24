import { z } from 'zod';
import { getCurrentUser } from '@/lib/auth';
import { ApiError, getClientIp, getRequestId, jsonError, jsonOk, parseJsonBody } from '@/lib/api';
import { createAdminSupabaseClient } from '@/lib/supabase/server';
import { sha256Hex } from '@/lib/security/crypto';
import { getServerEnv } from '@/lib/env';
import { verifyTurnstileToken } from '@/lib/security/turnstile';

export const dynamic = 'force-dynamic';

const schema = z.object({
  name: z.string().trim().min(2).max(100),
  email: z.string().trim().email().max(200),
  category: z.enum(['general', 'billing', 'refund', 'technical', 'privacy', 'grievance']).default('general'),
  subject: z.string().trim().min(3).max(160),
  message: z.string().trim().min(10).max(4000),
  turnstileToken: z.string().optional().nullable(),
});

export async function POST(request: Request) {
  const requestId = getRequestId(request);
  try {
    const body = await parseJsonBody(request, schema, 30_000);
    const ip = getClientIp(request);
    const ipHash = sha256Hex(`contact-ip:${ip}:${getServerEnv().rateLimitHashSalt}`);
    const admin = createAdminSupabaseClient();
    const { data: allowed } = await admin.rpc('check_rate_limit', { p_key_hash: `contact_5day:${ipHash}`, p_limit: 5, p_window_seconds: 86400 });
    if (allowed === false) throw new ApiError('RATE_LIMITED', 'Too many messages sent from this network today (limit 5 per day). Email support directly if urgent.', 429);

    const cap = await verifyTurnstileToken(body.turnstileToken ?? undefined, ip);
    if (cap.configured && !cap.ok) throw new ApiError('CAPTCHA_FAILED', cap.message || 'Please complete the CAPTCHA.', 403);

    const user = await getCurrentUser();
    const { data, error } = await admin.from('support_tickets').insert({
      user_id: user?.id ?? null,
      contact_email: body.email,
      name: body.name,
      category: body.category,
      subject: body.subject,
      message: body.message,
      status: 'open',
      priority: body.category === 'grievance' || body.category === 'privacy' ? 'high' : 'normal',
    }).select('id').single();
    if (error) throw error;

    return jsonOk({
      ok: true,
      ticketId: data!.id,
      reference: `QG-${data!.id.slice(0, 8).toUpperCase()}`,
      captchaConfigured: cap.configured,
      message: 'Your ticket is saved in our support queue. Our team replies from the support desk (automated email notifications to your inbox require RESEND_API_KEY configured on the server).',
    }, { status: 201 });
  } catch (err) {
    return jsonError(err, requestId);
  }
}
