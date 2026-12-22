import { planRenewalSummary, formatPaiseInr, annualSavingsPercent, effectiveMonthlyPricePaise } from './billing/pricing';

/** Pure plan display helpers — NO server-only imports so client UI can format DB plans passed as props. */

export interface PlanLikeForDisplay {
  code: string;
  name: string;
  kind: 'free' | 'one_time' | 'subscription';
  price_paise: number;
  billing_interval?: string | null;
  duration_days?: number | null;
  description?: string;
  features?: string[];
  entitlements?: {
    scope?: string;
    resumeLimit?: number;
    templates?: 'free' | 'all' | string;
    formats?: string[];
    tailoring?: boolean;
    lightCredits?: number;
    deepCredits?: number;
    creditReset?: string;
    coverLetterExport?: boolean;
    grants?: Array<{ feature: string; scope?: string; lifetime?: boolean; untilPeriodEnd?: boolean; days?: number }>;
  };
  razorpay_plan_id?: string | null;
  allow_fixed_term_pass?: boolean;
  highlight?: boolean;
}

export interface PlanCardDisplay {
  code: string;
  name: string;
  kind: PlanLikeForDisplay['kind'];
  priceLabel: string;
  priceUnitLabel: string;
  scopeNote: string;
  effectiveMonthlyNote: string | null;
  savingsNote: string | null;
  features: string[];
  renewalShort: string;
  renewalDetail: string;
  termsLine: string;
  checkoutKind: 'free' | 'one_time' | 'fixed_term' | 'subscription';
  autoRenews: boolean;
  resumeLimit: number | null;
  lightCredits: number;
  deepCredits: number;
  needsResumePick: boolean;
}

/**
 * Computes display pricing + exact renewal terms from DB plan fields (never hardcoded prices).
 * `autopayAvailable` must be computed server-side from feature_flags.subscriptions_autopay_enabled && plan.razorpay_plan_id && live Razorpay configured.
 */
export function buildPlanDisplay(input: {
  plan: PlanLikeForDisplay;
  autopayAvailable: boolean;
  monthlyPricePaiseForAnnual?: number | null;
}): PlanCardDisplay {
  const { plan } = input;
  const ent = plan.entitlements ?? {};
  const resumeLimit = typeof ent.resumeLimit === 'number' ? ent.resumeLimit : null;
  const lightCredits = typeof ent.lightCredits === 'number' ? ent.lightCredits : 0;
  const deepCredits = typeof ent.deepCredits === 'number' ? ent.deepCredits : 0;

  let checkoutKind: PlanCardDisplay['checkoutKind'] = 'one_time';
  let isFixedTerm = false;
  if (plan.kind === 'free' || plan.price_paise <= 0) {
    checkoutKind = 'free';
  } else if (plan.kind === 'subscription') {
    if (input.autopayAvailable) {
      checkoutKind = 'subscription';
    } else {
      checkoutKind = 'fixed_term';
      isFixedTerm = true;
    }
  }

  const renewal = planRenewalSummary({
    kind: plan.kind,
    billingInterval: plan.billing_interval,
    durationDays: plan.duration_days,
    isFixedTerm: isFixedTerm || (plan.kind === 'subscription' && !input.autopayAvailable),
  });

  let priceUnitLabel = '';
  if (plan.kind === 'free') priceUnitLabel = 'forever';
  else if (plan.kind === 'one_time') priceUnitLabel = 'one-time payment';
  else if (checkoutKind === 'fixed_term') priceUnitLabel = `one-time for ${plan.duration_days ?? (plan.billing_interval === 'year' ? 365 : 30)}-day pass`;
  else priceUnitLabel = plan.billing_interval === 'year' ? 'per year' : 'per month';

  const scopeNote =
    ent.scope === 'resume'
      ? `Lifetime PDF & DOCX downloads of your chosen unlocked resume, plus ${plan.duration_days ?? 30}-day account extras.`
      : plan.kind === 'subscription'
        ? 'Covers your account (up to your plan resume limit) for the access period.'
        : 'Free account access — no card required.';

  const features = Array.isArray(plan.features) ? plan.features : [];
  const grantsSummary = describeGrants(plan);

  let effectiveMonthlyNote: string | null = null;
  let savingsNote: string | null = null;
  if (plan.billing_interval === 'year' && plan.price_paise > 0) {
    effectiveMonthlyNote = `Equals ${formatPaiseInr(effectiveMonthlyPricePaise(plan.price_paise))}/month over the year`;
    if (input.monthlyPricePaiseForAnnual) {
      const pct = annualSavingsPercent(plan.price_paise, input.monthlyPricePaiseForAnnual);
      if (pct > 0) savingsNote = `Saves ${pct}% vs 12 monthly payments`;
    }
  }

  const termsLine = `${renewal.short}. ${renewal.detail}`;

  return {
    code: plan.code,
    name: plan.name,
    kind: plan.kind,
    priceLabel: formatPaiseInr(plan.price_paise),
    priceUnitLabel,
    scopeNote,
    effectiveMonthlyNote,
    savingsNote,
    features: features.length > 0 ? features : grantsSummary,
    renewalShort: renewal.short,
    renewalDetail: renewal.detail,
    termsLine,
    checkoutKind,
    autoRenews: renewal.autoRenews,
    resumeLimit,
    lightCredits,
    deepCredits,
    needsResumePick: ent.scope === 'resume' && (ent.grants ?? []).some((g) => g.scope === 'resume'),
  };
}

function describeGrants(plan: PlanLikeForDisplay): string[] {
  const ent = plan.entitlements ?? {};
  const out: string[] = [];
  if (typeof ent.resumeLimit === 'number') out.push(`${ent.resumeLimit} active resume${ent.resumeLimit === 1 ? '' : 's'}`);
  if (ent.templates === 'all') out.push('All active MVP templates');
  else out.push('3 free ATS templates');
  if (Array.isArray(ent.formats) && ent.formats.length) out.push(`Download formats: ${ent.formats.join(', ').toUpperCase()}`);
  if (typeof ent.lightCredits === 'number') {
    out.push(`${ent.lightCredits} light AI credits${ent.creditReset === 'monthly' ? ' refreshed monthly' : ent.creditReset === 'once' ? ' once' : ''}`);
  }
  if (typeof ent.deepCredits === 'number' && ent.deepCredits > 0) {
    out.push(`${ent.deepCredits} deep credits${ent.creditReset === 'monthly' ? ' per month' : ''}`);
  }
  if (ent.tailoring) out.push('Job-description tailoring with fact-locked diffs');
  if (ent.coverLetterExport) out.push('Cover letter PDF & DOCX download');
  for (const g of ent.grants ?? []) {
    if (g.feature === 'premium_templates') out.push(g.lifetime ? 'Lifetime Pro templates on this resume' : 'Pro templates during your plan');
    if (g.days) out.push(`30-day extras include ${g.feature.replace(/_/g, ' ')} (${g.days} days)`);
  }
  return [...new Set(out)];
}
