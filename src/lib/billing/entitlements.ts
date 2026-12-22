/**
 * Pure entitlement rules. No network calls — every input is verified server-side
 * against `entitlements` rows (inserted only by trusted payment functions/admins with reason).
 * Coverage is tested at >=90%.
 */

export const FEATURE_KEYS = {
  premiumPdf: 'premium_pdf',
  docxDownload: 'docx_download',
  premiumTemplates: 'premium_templates',
  tailoring: 'tailoring',
  coverLetter: 'cover_letter',
} as const;

export type FeatureKey = (typeof FEATURE_KEYS)[keyof typeof FEATURE_KEYS];

export interface EntitlementRowLike {
  feature: string;
  resume_id: string | null;
  starts_at: string;
  expires_at: string | null;
  revoked_at?: string | null;
}

export function isEntitlementActive(row: EntitlementRowLike, now: Date = new Date()): boolean {
  if (row.revoked_at) return false;
  const start = Date.parse(row.starts_at);
  if (Number.isNaN(start) || start > now.getTime()) return false;
  if (row.expires_at) {
    const exp = Date.parse(row.expires_at);
    if (Number.isNaN(exp) || exp <= now.getTime()) return false;
  }
  return true;
}

export function hasFeatureInRows(
  rows: EntitlementRowLike[],
  feature: FeatureKey | string,
  resumeId?: string | null,
  now: Date = new Date(),
): boolean {
  return rows.some(
    (r) =>
      r.feature === feature &&
      isEntitlementActive(r, now) &&
      (r.resume_id === null || (resumeId != null && r.resume_id === resumeId)),
  );
}

export interface ExportEntitlementSnapshot {
  premiumPdf: boolean;
  docxDownload: boolean;
  premiumTemplates: boolean;
}

export interface ExportDecision {
  allowed: boolean;
  code?: 'PRO_PDF_REQUIRED' | 'DOCX_LOCKED' | 'PRO_TEMPLATE_REQUIRED';
  reason?: string;
  paidStyle?: boolean;
}

export function decideResumeExport(input: {
  format: 'pdf' | 'docx';
  templateTier: 'free' | 'pro';
  templateActive?: boolean;
  entitlements: ExportEntitlementSnapshot;
}): ExportDecision {
  if (input.templateActive === false) {
    return { allowed: false, code: 'PRO_TEMPLATE_REQUIRED', reason: 'This template is not currently available for new exports.' };
  }
  if (input.format === 'docx') {
    if (!input.entitlements.docxDownload) {
      return {
        allowed: false,
        code: 'DOCX_LOCKED',
        reason: 'Editable DOCX downloads are included with the paid resume unlock or an active Pro plan. You can still download a free PDF.',
      };
    }
  }
  if (input.templateTier === 'pro' && !input.entitlements.premiumTemplates) {
    return {
      allowed: false,
      code: 'PRO_TEMPLATE_REQUIRED',
      reason: 'Pro templates are included with the paid resume unlock or an active Pro plan, or you can export a free basic PDF.',
    };
  }
  const isFreeBasicPdf = input.format === 'pdf' && input.templateTier === 'free';
  if (input.format === 'pdf' && !isFreeBasicPdf && !input.entitlements.premiumPdf) {
    return {
      allowed: false,
      code: 'PRO_PDF_REQUIRED',
      reason: 'This template uses Pro layout styling. Unlock Pro templates for this resume, use an active Pro plan, or export with a free basic layout.',
    };
  }
  return { allowed: true, paidStyle: !isFreeBasicPdf };
}

export function decideCoverLetterExport(allowedByEntitlement: boolean): ExportDecision {
  if (allowedByEntitlement) return { allowed: true, paidStyle: true };
  return {
    allowed: false,
    code: 'DOCX_LOCKED',
    reason: 'Cover letter PDF/DOCX downloads are included in the 30-day extras bundle or Pro plan. You can still edit and read your letter.',
  };
}

export interface ActiveSubscriptionLike {
  status: string;
  current_period_end: string | null;
  cancel_at_period_end?: boolean;
  grace_until?: string | null;
  plan?: { code?: string; price_paise?: number; kind?: string } | null;
}

export function computeEffectiveSubscriptionState(
  subs: ActiveSubscriptionLike[],
  now: Date = new Date(),
): { hasActivePro: boolean; nextEnd: string | null; inGrace: boolean; graceEndsAt: string | null } {
  const graceStatuses = new Set(['pending', 'past_due', 'halted']);
  const activeStatuses = new Set(['active', 'trialing']);
  let hasActivePro = false;
  let nextEnd: number | null = null;
  let inGrace = false;
  let graceEndsAt: number | null = null;

  for (const s of subs) {
    const endTs = s.current_period_end ? Date.parse(s.current_period_end) : NaN;
    const endValid = Number.isFinite(endTs) && endTs > now.getTime();
    if (activeStatuses.has(s.status) && (s.current_period_end === null || endValid)) {
      hasActivePro = true;
      if (Number.isFinite(endTs) && (nextEnd === null || endTs > nextEnd)) nextEnd = endTs;
    } else if (graceStatuses.has(s.status)) {
      const graceTs = s.grace_until ? Date.parse(s.grace_until) : NaN;
      if (Number.isFinite(graceTs) && graceTs > now.getTime()) {
        inGrace = true;
        hasActivePro = true;
        if (graceEndsAt === null || graceTs > graceEndsAt) graceEndsAt = graceTs;
      }
    }
  }

  return {
    hasActivePro,
    nextEnd: nextEnd ? new Date(nextEnd).toISOString() : null,
    inGrace,
    graceEndsAt: graceEndsAt ? new Date(graceEndsAt).toISOString() : null,
  };
}
