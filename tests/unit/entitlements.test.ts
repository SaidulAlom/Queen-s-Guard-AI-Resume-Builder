import { describe, expect, it } from 'vitest';
import {
  computeEffectiveSubscriptionState,
  decideCoverLetterExport,
  decideResumeExport,
  hasFeatureInRows,
  isEntitlementActive,
  type EntitlementRowLike,
} from '@/lib/billing/entitlements';

describe('entitlements pure logic', () => {
  const now = new Date('2026-12-21T12:00:00Z');
  it('checks revocation and expiry windows', () => {
    const base: EntitlementRowLike = { feature: 'premium_pdf', resume_id: null, starts_at: '2026-12-01T00:00:00Z', expires_at: null };
    expect(isEntitlementActive(base, now)).toBe(true);
    expect(isEntitlementActive({ ...base, revoked_at: '2026-12-20T00:00:00Z' }, now)).toBe(false);
    expect(isEntitlementActive({ ...base, expires_at: '2026-12-20T00:00:00Z' }, now)).toBe(false);
    expect(isEntitlementActive({ ...base, starts_at: '2027-01-01T00:00:00Z' }, now)).toBe(false);
    expect(isEntitlementActive({ ...base, starts_at: 'invalid' }, now)).toBe(false);
  });

  it('respects resume-scoped vs account-scoped grants', () => {
    const r1 = '11111111-1111-4111-8111-111111111111';
    const r2 = '22222222-2222-4222-8222-222222222222';
    const rows: EntitlementRowLike[] = [{ feature: 'docx_download', resume_id: r1, starts_at: '2026-12-01T00:00:00Z', expires_at: null }];
    expect(hasFeatureInRows(rows, 'docx_download', r1, now)).toBe(true);
    expect(hasFeatureInRows(rows, 'docx_download', r2, now)).toBe(false);
    expect(hasFeatureInRows(rows, 'docx_download', null, now)).toBe(false);

    const acct: EntitlementRowLike[] = [{ feature: 'cover_letter', resume_id: null, starts_at: '2026-12-01T00:00:00Z', expires_at: '2027-01-01T00:00:00Z' }];
    expect(hasFeatureInRows(acct, 'cover_letter', null, now)).toBe(true);
  });

  it('enforces free basic PDF on free templates and paid entitlements for DOCX/pro templates', () => {
    const none = { premiumPdf: false, docxDownload: false, premiumTemplates: false };
    expect(decideResumeExport({ format: 'pdf', templateTier: 'free', entitlements: none }).allowed).toBe(true);
    expect(decideResumeExport({ format: 'pdf', templateTier: 'pro', entitlements: none }).code).toBe('PRO_TEMPLATE_REQUIRED');
    expect(decideResumeExport({ format: 'docx', templateTier: 'free', entitlements: none }).code).toBe('DOCX_LOCKED');
    expect(decideResumeExport({ format: 'pdf', templateTier: 'free', templateActive: false, entitlements: none }).allowed).toBe(false);

    const unlocked = { premiumPdf: true, docxDownload: true, premiumTemplates: true };
    expect(decideResumeExport({ format: 'pdf', templateTier: 'pro', entitlements: unlocked }).paidStyle).toBe(true);
    expect(decideResumeExport({ format: 'docx', templateTier: 'pro', entitlements: unlocked }).allowed).toBe(true);

    const onlyPdf = { premiumPdf: true, docxDownload: false, premiumTemplates: false };
    expect(decideResumeExport({ format: 'pdf', templateTier: 'free', entitlements: onlyPdf }).allowed).toBe(true);
    expect(decideCoverLetterExport(false).allowed).toBe(false);
    expect(decideCoverLetterExport(true).allowed).toBe(true);
  });

  it('summarises subscriptions and 3-day grace honestly', () => {
    const res = computeEffectiveSubscriptionState([
      { status: 'active', current_period_end: '2027-01-20T00:00:00Z', cancel_at_period_end: true },
      { status: 'halted', current_period_end: null, grace_until: '2026-12-24T00:00:00Z' },
    ], now);
    expect(res.hasActivePro).toBe(true);
    expect(res.inGrace).toBe(true);
    expect(res.graceEndsAt).toBe('2026-12-24T00:00:00.000Z');

    const expiredGrace = computeEffectiveSubscriptionState([{ status: 'halted', current_period_end: null, grace_until: '2026-12-20T00:00:00Z' }], now);
    expect(expiredGrace.hasActivePro).toBe(false);
    expect(expiredGrace.inGrace).toBe(false);
  });
});
