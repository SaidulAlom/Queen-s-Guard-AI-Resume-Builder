import { NextResponse } from 'next/server';
import { z } from 'zod';
import { requireUser } from '@/lib/auth';
import { getRequestId, jsonError, jsonOk, parseJsonBody } from '@/lib/api';
import { createAdminSupabaseClient, createServerSupabaseClient } from '@/lib/supabase/server';
import { POLICY_VERSION } from '@/lib/legal';

export const dynamic = 'force-dynamic';

const consentSchema = z.object({
  action: z.enum(['grant', 'withdraw']),
  purpose: z.enum(['ai_processing', 'marketing', 'analytics', 'terms_acceptance']),
  provider: z.enum(['gemini', 'openai', 'anthropic']).nullable().optional(),
  providers: z.array(z.enum(['gemini', 'openai', 'anthropic'])).max(3).optional(),
  metadata: z.record(z.string(), z.unknown()).optional(),
});

export async function GET(request: Request) {
  const requestId = getRequestId(request);
  try {
    const user = await requireUser({ allowAnonymous: true });
    const sb = await createServerSupabaseClient();
    const { data, error } = await sb
      .from('consents')
      .select('id, purpose, provider, policy_version, granted_at, withdrawn_at, metadata')
      .eq('user_id', user.id)
      .order('granted_at', { ascending: false })
      .limit(200);
    if (error) throw error;
    return jsonOk({ consents: data ?? [] });
  } catch (err) {
    return jsonError(err, requestId);
  }
}

export async function POST(request: Request) {
  const requestId = getRequestId(request);
  try {
    const user = await requireUser({ allowAnonymous: true });
    const body = await parseJsonBody(request, consentSchema);
    const admin = createAdminSupabaseClient();

    if (body.purpose === 'ai_processing') {
      const providers: Array<'gemini' | 'openai' | 'anthropic' | null> = body.providers && body.providers.length > 0
        ? body.providers
        : body.provider
          ? [body.provider]
          : body.action === 'grant'
            ? ['gemini']
            : [null]; // withdraw with no provider withdraws all AI consents
      let lastConsentId: string | null = null;
      if (body.action === 'grant' && (providers.length === 0 || providers.includes(null))) {
        return NextResponse.json({ error: { code: 'PROVIDER_REQUIRED', message: 'Choose at least one AI provider to consent to.', requestId } }, { status: 422 });
      }
      if (body.action === 'withdraw' && providers.includes(null)) {
        await admin.from('consents').update({ withdrawn_at: new Date().toISOString(), updated_at: new Date().toISOString() }).eq('user_id', user.id).eq('purpose', 'ai_processing').is('withdrawn_at', null);
      } else {
        for (const p of providers) {
          if (body.action === 'withdraw') {
            await admin.from('consents').update({ withdrawn_at: new Date().toISOString(), updated_at: new Date().toISOString() }).eq('user_id', user.id).eq('purpose', 'ai_processing').eq('provider', p as string).is('withdrawn_at', null);
          } else {
            // Close previous active grant for this (purpose, provider) before inserting new one (unique partial index).
            await admin.from('consents').update({ withdrawn_at: new Date().toISOString(), updated_at: new Date().toISOString() }).eq('user_id', user.id).eq('purpose', 'ai_processing').eq('provider', p as string).is('withdrawn_at', null);
            const { data: inserted, error: insErr } = await admin.from('consents').insert({
              user_id: user.id,
              purpose: body.purpose,
              provider: p as string,
              policy_version: POLICY_VERSION,
              metadata: body.metadata ?? {},
            }).select('id').single();
            if (insErr) throw insErr;
            if (inserted?.id) lastConsentId = inserted.id as string;
          }
        }
      }
      return jsonOk({ ok: true, consentId: lastConsentId });
    }

    // Non-provider purposes store provider = NULL.
    await admin.from('consents')
      .update({ withdrawn_at: new Date().toISOString(), updated_at: new Date().toISOString() })
      .eq('user_id', user.id)
      .eq('purpose', body.purpose)
      .is('provider', null)
      .is('withdrawn_at', null);

    if (body.action === 'grant') {
      const { data: insRow, error } = await admin.from('consents').insert({
        user_id: user.id,
        purpose: body.purpose,
        provider: null,
        policy_version: POLICY_VERSION,
        metadata: body.metadata ?? {},
      }).select('id').single();
      if (error) throw error;
      if (body.purpose === 'marketing') {
        await admin.from('profiles').update({ marketing_opt_in: true }).eq('user_id', user.id);
      }
      return jsonOk({ ok: true, consentId: insRow?.id ?? null });
    } else if (body.purpose === 'marketing') {
      await admin.from('profiles').update({ marketing_opt_in: false }).eq('user_id', user.id);
    }

    return jsonOk({ ok: true });
  } catch (err) {
    return jsonError(err, requestId);
  }
}
