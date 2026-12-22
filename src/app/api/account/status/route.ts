import { z } from 'zod';
import { requireUser } from '@/lib/auth';
import { getRequestId, jsonError, jsonOk } from '@/lib/api';
import { createAdminSupabaseClient } from '@/lib/supabase/server';
import { userEntitlementFlags, loadActivePlanSummaries } from '@/lib/server-resumes';
import { getAiCapability } from '@/lib/env';
import { getFeatureFlags } from '@/lib/settings';
import { POLICY_VERSION, AI_CONSENT_PROVIDER_DETAILS } from '@/lib/legal';
import { getAppSettingValue } from '@/lib/settings';
import { DEFAULT_AI_RUNTIME } from '@/lib/ai/gateway';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const requestId = getRequestId(request);
  try {
    const user = await requireUser({ allowAnonymous: true });
    const url = new URL(request.url);
    const resumeIdRaw = url.searchParams.get('resumeId');
    const resumeId = resumeIdRaw && z.string().uuid().safeParse(resumeIdRaw).success ? resumeIdRaw : null;
    const admin = createAdminSupabaseClient();

    const [flags, plans, creditsLight, creditsDeep, entFlags, creditSumLight, creditSumDeep, profileRes, consentRes, countRes, subsRes] = await Promise.all([
      getFeatureFlags(),
      loadActivePlanSummaries(),
      admin.rpc('credit_pool_balance', { p_user_id: user.id, p_pool: 'light' }),
      admin.rpc('credit_pool_balance', { p_user_id: user.id, p_pool: 'deep' }),
      userEntitlementFlags(user.id, resumeId),
      admin.from('ai_credit_ledger').select('delta').eq('user_id', user.id).eq('pool', 'light').gt('delta', 0),
      admin.from('ai_credit_ledger').select('delta').eq('user_id', user.id).eq('pool', 'deep').gt('delta', 0),
      admin.from('profiles').select('user_id, name, ai_provider_preference, marketing_opt_in, guest_expires_at, status').eq('user_id', user.id).maybeSingle(),
      admin.from('consents').select('id, purpose, provider, granted_at').eq('user_id', user.id).is('withdrawn_at', null),
      admin.from('resumes').select('id', { count: 'exact', head: true }).eq('user_id', user.id).is('deleted_at', null),
      admin.from('subscriptions').select('id, status, current_period_end, cancel_at_period_end, plan_id, provider_mode, razorpay_subscription_id').eq('user_id', user.id).order('created_at', { ascending: false }).limit(10),
    ]);

    const cap = getAiCapability();
    const consents = (consentRes.data ?? []) as Array<{ id: string; purpose: string; provider: string | null }>;
    const aiConsents = consents.filter((c) => c.purpose === 'ai_processing');
    const profileProvider = (profileRes.data?.ai_provider_preference as 'gemini' | 'openai' | 'anthropic' | undefined) ?? cap.defaultProvider;

    const sumGranted = (rows: Array<{ delta: number }> | null) => (rows ?? []).reduce((a, r) => a + (r.delta || 0), 0);
    const lightLeft = typeof creditsLight.data === 'number' ? creditsLight.data : Number(creditsLight.data ?? 0);
    const deepLeft = typeof creditsDeep.data === 'number' ? creditsDeep.data : Number(creditsDeep.data ?? 0);

    return jsonOk({
      user: { id: user.id, email: user.email, emailVerified: user.emailVerified, isAnonymous: user.isAnonymous, name: user.name },
      entitlements: entFlags,
      credits: {
        light: Number.isFinite(lightLeft) ? lightLeft : 0,
        deep: Number.isFinite(deepLeft) ? deepLeft : 0,
        lightGrantedTotal: sumGranted(creditSumLight.data as Array<{ delta: number }>),
        deepGrantedTotal: sumGranted(creditSumDeep.data as Array<{ delta: number }>),
      },
      resumeCount: countRes.count ?? 0,
      plans,
      subscriptions: subsRes.data ?? [],
      flags,
      ai: {
        flagEnabled: flags.ai_enabled !== false,
        liveProviderConnected: cap.enabled,
        connectedProviders: cap.providers,
        defaultProvider: cap.defaultProvider,
        profileProvider,
        providerLabel: AI_CONSENT_PROVIDER_DETAILS[profileProvider]?.label ?? 'Google Gemini',
        providerNote: AI_CONSENT_PROVIDER_DETAILS[profileProvider]?.regionNote ?? '',
        consentedProviders: aiConsents.map((c) => c.provider).filter(Boolean) as Array<'gemini' | 'openai' | 'anthropic'>,
        hasAnyAiConsent: aiConsents.length > 0,
        consentPolicyVersion: POLICY_VERSION,
      taskCosts: (await getAppSettingValue<{ taskCosts?: Record<string, { pool: 'light' | 'deep'; amount: number }> }>('ai_runtime', DEFAULT_AI_RUNTIME))?.taskCosts ?? DEFAULT_AI_RUNTIME.taskCosts,
      },
      profile: profileRes.data ?? null,
    });
  } catch (err) {
    return jsonError(err, requestId);
  }
}
