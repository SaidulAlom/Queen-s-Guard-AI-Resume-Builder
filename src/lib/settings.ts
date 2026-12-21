import 'server-only';
import { unstable_cache } from 'next/cache';
import { createAdminSupabaseClient, createServerSupabaseClient } from '@/lib/supabase/server';
import { createClient } from '@supabase/supabase-js';
import { getPublicEnv, getServerEnv } from '@/lib/env';

export interface PlanRow {
  id: string;
  code: string;
  name: string;
  kind: 'free' | 'one_time' | 'subscription';
  price_paise: number;
  currency: string;
  billing_interval: string | null;
  interval_count: number;
  duration_days: number | null;
  description: string;
  features: string[];
  entitlements: Record<string, unknown> & {
    scope?: string;
    resumeLimit?: number;
    templates?: 'free' | 'all';
    formats?: string[];
    coverLetterExport?: boolean;
    tailoring?: boolean;
    lightCredits?: number;
    deepCredits?: number;
    creditReset?: string;
    grants?: Array<{ feature: string; scope?: string; lifetime?: boolean; untilPeriodEnd?: boolean; days?: number }>;
  };
  highlight: boolean;
  razorpay_plan_id: string | null;
  allow_fixed_term_pass: boolean;
  active: boolean;
  sort_order: number;
}

export interface PublicBusinessInfo {
  operator: string;
  launchDomain: string;
  supportEmail: string;
  grievanceEmail: string;
  postalAddress: string;
  minimumAge: number;
  gstRegistered: boolean;
}

const FALLBACK_BUSINESS: PublicBusinessInfo = {
  operator: 'QueensGuard.tech',
  launchDomain: 'resume.queensguard.tech',
  supportEmail: 'support@queensguard.tech',
  grievanceEmail: 'grievance@queensguard.tech',
  postalAddress: '',
  minimumAge: 18,
  gstRegistered: false,
};

function anonymousDbClient() {
  const url = getServerEnv().supabaseInternalUrl || getPublicEnv().supabaseUrl;
  return createClient(url, getPublicEnv().supabaseAnonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export async function getPlansFromDb(includeInactive = false): Promise<PlanRow[]> {
  try {
    const sb = includeInactive ? createAdminSupabaseClient() : anonymousDbClient();
    let query = sb.from('plans').select('*').order('sort_order', { ascending: true });
    if (!includeInactive) query = query.eq('active', true);
    const { data, error } = await query;
    if (error || !data) return [];
    return (data as unknown as PlanRow[]).map((p) => ({
      ...p,
      features: Array.isArray(p.features) ? p.features : [],
      entitlements: (p.entitlements ?? {}) as PlanRow['entitlements'],
    }));
  } catch {
    return [];
  }
}

const cachedPublicPlans = unstable_cache(() => getPlansFromDb(false), ['public-plans-v2'], { tags: ['plans'], revalidate: 300 });

export async function getActivePlans(): Promise<PlanRow[]> {
  try {
    return await cachedPublicPlans();
  } catch {
    return getPlansFromDb(false);
  }
}

export async function getAllPlans(): Promise<PlanRow[]> {
  return getPlansFromDb(true);
}

export async function getPlanByCode(code: string): Promise<PlanRow | null> {
  const plans = await getActivePlans();
  return plans.find((p) => p.code === code) ?? null;
}

export interface DbTemplateRow {
  id: string;
  slug: string;
  name: string;
  class: 'ATS' | 'Visual';
  layout: string;
  tier: 'free' | 'pro';
  tagline: string;
  description: string;
  best_for: string[];
  config: Record<string, unknown>;
  is_mvp: boolean;
  sort_order: number;
  active: boolean;
}

export async function getTemplatesFromDb(includeInactive = false): Promise<DbTemplateRow[]> {
  try {
    const sb = includeInactive ? createAdminSupabaseClient() : anonymousDbClient();
    let query = sb.from('resume_templates').select('*').order('sort_order', { ascending: true });
    if (!includeInactive) query = query.eq('active', true);
    const { data, error } = await query;
    if (error || !data) return [];
    return data as unknown as DbTemplateRow[];
  } catch {
    return [];
  }
}

const cachedPublicTemplates = unstable_cache(() => getTemplatesFromDb(false), ['public-templates-v2'], { tags: ['templates'], revalidate: 300 });

export async function getActiveTemplatesFromDb(): Promise<DbTemplateRow[]> {
  try {
    return await cachedPublicTemplates();
  } catch {
    return getTemplatesFromDb(false);
  }
}

export interface FeatureFlagState {
  key: string;
  enabled: boolean;
  rolloutPercent: number;
}

export async function getFeatureFlags(): Promise<Record<string, boolean>> {
  try {
    const sb = anonymousDbClient();
    const { data, error } = await sb.from('feature_flags').select('key, enabled');
    if (error || !data) throw new Error('flags');
    const map: Record<string, boolean> = {};
    for (const row of data as Array<{ key: string; enabled: boolean }>) map[row.key] = Boolean(row.enabled);
    return map;
  } catch {
    return {
      payments_enabled: true,
      ai_enabled: true,
      subscriptions_autopay_enabled: false,
      referrals_enabled: true,
      public_free_tools_enabled: true,
    };
  }
}

export async function isFeatureEnabled(key: string, fallback = false): Promise<boolean> {
  try {
    const admin = createAdminSupabaseClient();
    const { data, error } = await admin.from('feature_flags').select('enabled').eq('key', key).maybeSingle();
    if (!error && data) return Boolean((data as { enabled: boolean }).enabled);
  } catch {
    // fall through
  }
  return fallback;
}

export async function getPublicBusinessInfo(): Promise<PublicBusinessInfo> {
  try {
    const sb = anonymousDbClient();
    const { data, error } = await sb.from('app_settings').select('value').eq('key', 'public_business').eq('is_public', true).maybeSingle();
    if (error || !data?.value) return FALLBACK_BUSINESS;
    const v = data.value as Partial<PublicBusinessInfo>;
    return {
      operator: typeof v.operator === 'string' && v.operator ? v.operator : FALLBACK_BUSINESS.operator,
      launchDomain: typeof v.launchDomain === 'string' && v.launchDomain ? v.launchDomain : FALLBACK_BUSINESS.launchDomain,
      supportEmail: typeof v.supportEmail === 'string' && v.supportEmail ? v.supportEmail : FALLBACK_BUSINESS.supportEmail,
      grievanceEmail: typeof v.grievanceEmail === 'string' && v.grievanceEmail ? v.grievanceEmail : FALLBACK_BUSINESS.grievanceEmail,
      postalAddress: typeof v.postalAddress === 'string' ? v.postalAddress : '',
      minimumAge: typeof v.minimumAge === 'number' ? v.minimumAge : 18,
      gstRegistered: Boolean(v.gstRegistered),
    };
  } catch {
    return FALLBACK_BUSINESS;
  }
}

export async function getAppSettingValue<T = Record<string, unknown>>(key: string, fallback: T): Promise<T> {
  try {
    const admin = createAdminSupabaseClient();
    const { data, error } = await admin.from('app_settings').select('value').eq('key', key).maybeSingle();
    if (error || !data?.value) return fallback;
    return data.value as T;
  } catch {
    return fallback;
  }
}

export async function adminMfaRequired(): Promise<boolean> {
  const val = await getAppSettingValue<unknown>('admin_mfa_required', true);
  if (typeof val === 'boolean') return val;
  if (val && typeof val === 'object' && 'enabled' in (val as Record<string, unknown>)) return Boolean((val as Record<string, unknown>).enabled);
  return true; // Default is required=true when not explicitly set.
}

export interface UserEntitlementGrant {
  feature: string;
  resume_id: string | null;
  starts_at: string;
  expires_at: string | null;
  source_type: string;
}

export async function loadUserEntitlements(userId: string): Promise<UserEntitlementGrant[]> {
  const admin = createAdminSupabaseClient();
  const { data, error } = await admin
    .from('entitlements')
    .select('feature, resume_id, starts_at, expires_at, source_type')
    .eq('user_id', userId)
    .is('revoked_at', null);
  if (error || !data) return [];
  return data as UserEntitlementGrant[];
}

export async function loadActiveSubscriptions(userId: string) {
  const sb = await createServerSupabaseClient();
  const { data, error } = await sb
    .from('subscriptions')
    .select('id, plan_id, provider_mode, razorpay_subscription_id, status, current_period_start, current_period_end, cancel_at_period_end, cancelled_at, grace_until')
    .eq('user_id', userId)
    .order('created_at', { ascending: false });
  if (error || !data) return [];
  return data;
}
