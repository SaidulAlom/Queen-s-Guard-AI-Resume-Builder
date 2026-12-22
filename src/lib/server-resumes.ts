import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createAdminSupabaseClient, createServerSupabaseClient } from '@/lib/supabase/server';
import { getPlansFromDb, loadUserEntitlements, type PlanRow } from '@/lib/settings';
import { hasFeatureInRows, FEATURE_KEYS } from '@/lib/billing/entitlements';
import { planRenewalSummary } from '@/lib/billing/pricing';
import { formatINRFromPaise } from '@/lib/utils';
import { mapDbResumeRow } from '@/lib/db-map';
import { ApiError } from '@/lib/api';
import type { ResumeWithMeta } from '@/features/templates/types';
import type { ResumeDatabaseRow } from '@/features/templates/types';

export interface TemplateSummary {
  id: string;
  slug: string;
  name: string;
  tier: 'free' | 'pro';
  class: 'ATS' | 'Visual';
  active: boolean;
}

export async function loadTemplateSummariesMap(): Promise<Record<string, TemplateSummary>> {
  const admin = createAdminSupabaseClient();
  const { data } = await admin.from('resume_templates').select('id, slug, name, tier, class, active');
  const map: Record<string, TemplateSummary> = {};
  for (const r of (data ?? []) as TemplateSummary[]) map[r.id] = r;
  return map;
}

export async function mapResumeDbRows(rows: ResumeDatabaseRow[]): Promise<ResumeWithMeta[]> {
  const tplMap = await loadTemplateSummariesMap();
  return rows.map((r) => {
    const embedded = (r as unknown as { resume_templates?: { slug?: string; name?: string; tier?: string; class?: string } | null }).resume_templates;
    const t = tplMap[r.template_id] ?? (embedded?.slug ? {
      id: r.template_id,
      slug: embedded.slug,
      name: embedded.name || embedded.slug,
      tier: (embedded.tier === 'pro' ? 'pro' : 'free') as 'free' | 'pro',
      class: (embedded.class === 'Visual' ? 'Visual' : 'ATS') as 'ATS' | 'Visual',
      active: true,
    } : null);
    const meta = t
      ? { slug: t.slug, name: t.name, tier: t.tier, class: t.class }
      : { slug: 'ats-classic', name: 'ATS Classic', tier: 'free' as const, class: 'ATS' as const };
    return mapDbResumeRow(r, meta);
  });
}

export async function fetchOwnResumeRow(client: SupabaseClient, userId: string, resumeId: string) {
  const { data, error } = await client
    .from('resumes')
    .select('*, resume_templates(slug, name, tier, class)')
    .eq('id', resumeId)
    .eq('user_id', userId)
    .is('deleted_at', null)
    .maybeSingle();
  if (error) throw error;
  return data as unknown as (ResumeDatabaseRow & { resume_templates?: { slug: string; name: string; tier: 'free' | 'pro'; class: 'ATS' | 'Visual' } | null }) | null;
}

export async function getOwnedResumeWithMeta(userId: string, resumeId: string): Promise<ResumeWithMeta> {
  const sb = await createServerSupabaseClient();
  const row = await fetchOwnResumeRow(sb, userId, resumeId);
  if (!row) throw new ApiError('RESUME_NOT_FOUND', 'We could not find that resume in your account.', 404);
  const mapped = await mapResumeDbRows([row]);
  return mapped[0]!;
}

export async function getLiveTemplateMetaBySlug(slug: string): Promise<{ id: string; slug: string; name: string; tier: 'free' | 'pro'; class: 'ATS' | 'Visual'; active: boolean } | null> {
  const admin = createAdminSupabaseClient();
  const { data } = await admin.from('resume_templates').select('id, slug, name, tier, class, active').eq('slug', slug).maybeSingle();
  return data ? (data as { id: string; slug: string; name: string; tier: 'free' | 'pro'; class: 'ATS' | 'Visual'; active: boolean }) : null;
}

export async function userEntitlementFlags(userId: string, resumeId?: string | null) {
  const rows = await loadUserEntitlements(userId);
  return {
    premiumPdf: hasFeatureInRows(rows, FEATURE_KEYS.premiumPdf, resumeId ?? null),
    docxDownload: hasFeatureInRows(rows, FEATURE_KEYS.docxDownload, resumeId ?? null),
    premiumTemplates: hasFeatureInRows(rows, FEATURE_KEYS.premiumTemplates, resumeId ?? null),
    tailoring: hasFeatureInRows(rows, FEATURE_KEYS.tailoring, null),
    coverLetter: hasFeatureInRows(rows, FEATURE_KEYS.coverLetter, null),
  };
}

export function planToPublicSummary(plan: PlanRow) {
  const renewal = planRenewalSummary({
    kind: plan.kind,
    ...(plan.billing_interval ? { billingInterval: plan.billing_interval } : {}),
    ...(plan.duration_days !== null ? { durationDays: plan.duration_days } : {}),
    isFixedTerm: plan.kind === 'subscription' && plan.allow_fixed_term_pass && !plan.razorpay_plan_id,
  });
  return {
    id: plan.id,
    code: plan.code,
    name: plan.name,
    kind: plan.kind,
    pricePaise: plan.price_paise,
    priceLabel: plan.price_paise === 0 ? 'Free' : formatINRFromPaise(plan.price_paise),
    currency: plan.currency,
    billingInterval: plan.billing_interval,
    durationDays: plan.duration_days,
    description: plan.description,
    features: plan.features,
    highlight: plan.highlight,
    resumeLimit: typeof plan.entitlements.resumeLimit === 'number' ? plan.entitlements.resumeLimit : null,
    templatesTier: plan.entitlements.templates ?? 'free',
    formats: plan.entitlements.formats ?? ['pdf'],
    lightCredits: plan.entitlements.lightCredits ?? 0,
    deepCredits: plan.entitlements.deepCredits ?? 0,
    termsLine: renewal.detail,
    renewalLabel: renewal.short,
    autoRenews: renewal.autoRenews,
  };
}

export async function loadActivePlanSummaries() {
  const plans = await getPlansFromDb(false);
  return plans.map(planToPublicSummary);
}
