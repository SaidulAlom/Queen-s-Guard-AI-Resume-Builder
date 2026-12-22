import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getCurrentUser } from '@/lib/auth';
import { getAiCapability } from '@/lib/env';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { SettingsClient } from '@/components/settings/settings-client';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Account settings' };

export default async function SettingsPage() {
  const user = await getCurrentUser();
  if (!user) redirect('/login?next=/app/settings');

  const sb = await createServerSupabaseClient();
  const [{ data: profile }, { data: consents }] = await Promise.all([
    sb.from('profiles').select('user_id, name, locale, country, age_confirmed, marketing_opt_in, ai_provider_preference, referral_code, status, scheduled_deletion_at, guest_expires_at').eq('user_id', user.id).maybeSingle(),
    sb.from('consents').select('purpose, provider, granted_at, withdrawn_at').eq('user_id', user.id).is('withdrawn_at', null),
  ]);

  const cap = getAiCapability();

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Settings &amp; privacy</h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">Control your profile, AI consent, marketing opt-in, data export and account deletion.</p>
      </div>

      <SettingsClient
        user={{ id: user.id, email: user.email, isAnonymous: user.isAnonymous }}
        initialProfile={{
          name: (profile?.name as string) || user.name || '',
          marketing_opt_in: Boolean(profile?.marketing_opt_in),
          ai_provider_preference: ((profile?.ai_provider_preference as string) || 'gemini') as 'gemini' | 'openai' | 'anthropic',
          age_confirmed: Boolean(profile?.age_confirmed),
        }}
        deletionPending={profile?.status === 'deletion_pending'}
        scheduledDeletionAt={(profile?.scheduled_deletion_at as string) ?? null}
        aiStatus={{
          liveProviderConnected: cap.enabled,
          providerLabel: cap.defaultProvider === 'gemini' ? 'Google Gemini' : cap.defaultProvider === 'openai' ? 'OpenAI' : 'Anthropic Claude',
          providers: cap.providers,
          defaultProvider: cap.defaultProvider,
          consentedProviders: [...new Set((consents ?? []).filter((c) => c.purpose === 'ai_processing' && c.provider).map((c) => c.provider as 'gemini' | 'openai' | 'anthropic'))],
        }}
      />

      <p className="text-xs text-slate-500">More details on what we keep and for how long: <Link href="/privacy" className="underline">Privacy Notice</Link> and <Link href="/delete-account" className="underline">Delete account policy</Link>.</p>
    </div>
  );
}
