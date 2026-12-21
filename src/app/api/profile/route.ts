import { z } from 'zod';
import { requireUser } from '@/lib/auth';
import { getRequestId, jsonError, jsonOk, parseJsonBody } from '@/lib/api';
import { createAdminSupabaseClient, createServerSupabaseClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

const profilePatchSchema = z.object({
  name: z.string().max(100).optional(),
  locale: z.enum(['en-IN', 'en', 'hi', 'as', 'bn']).optional(),
  country: z.string().length(2).optional(),
  marketing_opt_in: z.boolean().optional(),
  ai_provider_preference: z.enum(['gemini', 'openai', 'anthropic']).optional(),
  age_confirmed: z.literal(true).optional(),
});

export async function GET(request: Request) {
  const requestId = getRequestId(request);
  try {
    const user = await requireUser({ allowAnonymous: true });
    const sb = await createServerSupabaseClient();
    const { data, error } = await sb.from('profiles').select('id, user_id, name, locale, country, age_confirmed, referral_code, status, ai_provider_preference, marketing_opt_in, deletion_requested_at, scheduled_deletion_at, guest_expires_at, created_at').eq('user_id', user.id).maybeSingle();
    if (error) throw error;
    return jsonOk({ profile: data, user });
  } catch (err) {
    return jsonError(err, requestId);
  }
}

export async function PATCH(request: Request) {
  const requestId = getRequestId(request);
  try {
    const user = await requireUser({ allowAnonymous: true });
    const body = await parseJsonBody(request, profilePatchSchema);
    const sb = await createServerSupabaseClient();
    const clean: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(body)) if (v !== undefined) clean[k] = v;
    if (Object.keys(clean).length === 0) return jsonOk({ ok: true });

    const { data, error } = await sb.from('profiles').update(clean).eq('user_id', user.id).select('user_id, name, age_confirmed, locale, country, marketing_opt_in, ai_provider_preference, status').maybeSingle();
    if (error) throw error;
    void createAdminSupabaseClient;
    return jsonOk({ ok: true, profile: data });
  } catch (err) {
    return jsonError(err, requestId);
  }
}
