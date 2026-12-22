import { headers } from 'next/headers';
import { getCurrentUser } from '@/lib/auth';
import { getActivePlans, getPublicBusinessInfo, isFeatureEnabled, getAppSettingValue } from '@/lib/settings';
import { planAutoPayAvailable } from '@/lib/billing/checkout';
import { buildPlanDisplay } from '@/lib/plan-display';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { PlanPricingCards, type PricingCardItem, type ResumeOption } from '@/components/checkout/plan-pricing-cards';

/** Server-rendered pricing block — every price & term read live from DB plans + settings. */
export async function PricingSection({
  showCoupon = true,
  resumeId = null,
  preselectResume = null,
  id,
}: {
  showCoupon?: boolean;
  resumeId?: string | null;
  preselectResume?: string | null;
  id?: string;
} = {}) {
  const [plans, user, headerStore, autopayFlag, biz, billingCfg] = await Promise.all([
    getActivePlans(),
    getCurrentUser(),
    headers(),
    isFeatureEnabled('subscriptions_autopay_enabled', false),
    getPublicBusinessInfo(),
    getAppSettingValue<{ minimumPayablePaise?: number; gstRegistered?: boolean; gstRatePercent?: number }>('billing', { minimumPayablePaise: 4900, gstRegistered: false, gstRatePercent: 18 }),
  ]);

  const monthlyPlan = plans.find((p) => p.code === 'pro_monthly');
  const items: PricingCardItem[] = plans.map((plan) => ({
    planId: plan.id,
    display: buildPlanDisplay({
      plan,
      autopayAvailable: planAutoPayAvailable(plan, autopayFlag),
      monthlyPricePaiseForAnnual: monthlyPlan?.price_paise ?? null,
    }),
  }));

  let resumes: ResumeOption[] | null = null;
  if (user && !user.isAnonymous) {
    try {
      const sb = await createServerSupabaseClient();
      const { data } = await sb.from('resumes').select('id, title').eq('user_id', user.id).is('deleted_at', null).order('updated_at', { ascending: false }).limit(100);
      resumes = (data ?? []).map((r) => ({ id: r.id as string, title: r.title as string }));
    } catch { resumes = []; }
  }

  return (
    <div id={id} className="space-y-4">
      <PlanPricingCards
        items={items}
        showCoupon={showCoupon}
        isLoggedIn={Boolean(user)}
        isAnonymous={Boolean(user?.isAnonymous)}
        emailVerified={Boolean(user?.emailVerified)}
        resumes={resumes}
        nextPath={resumeId ? `/app/resumes/${resumeId}/edit?tab=export` : '/pricing'}
        nonce={headerStore.get('x-nonce') || undefined}
        initialResumeId={preselectResume}
      />
      <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
        Seller/operator: {biz.operator}. {biz.gstRegistered ? `GST ${billingCfg.gstRatePercent ?? 18}% applicable and shown itemised.` : 'We are not GST-registered, so no GST is charged or shown on invoices (see our refund and terms pages).'}
      </p>
    </div>
  );
}
