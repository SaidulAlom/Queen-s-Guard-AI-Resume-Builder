import { formatPaiseInr } from '@/lib/billing/pricing';
import { buildPlanDisplay, type PlanLikeForDisplay } from '@/lib/plan-display';
import { isRazorpayLiveConfigured, planAutoPayAvailable } from '@/lib/billing/checkout';
import { getAppSettingValue, isFeatureEnabled } from '@/lib/settings';

export async function PlanComparisonTable({ plans }: { plans: Array<PlanLikeForDisplay & { id?: string }> }) {
  const autopayFlag = await isFeatureEnabled('subscriptions_autopay_enabled', false);
  const billingCfg = await getAppSettingValue<{ gstRegistered?: boolean }>('billing', { gstRegistered: false });
  const gstRegistered = Boolean(billingCfg.gstRegistered);
  const ordered = [...plans].sort((a, b) => {
    const rank = (code: string) => ({ free: 0, premium_download: 1, pro_monthly: 2, pro_annual: 3 } as Record<string, number>)[code] ?? 9;
    return rank(a.code) - rank(b.code);
  });
  const displays = ordered.map((p) => buildPlanDisplay({ plan: p, autopayAvailable: planAutoPayAvailable(p as Parameters<typeof planAutoPayAvailable>[0], autopayFlag && isRazorpayLiveConfigured()) }));
  const entFor = (i: number) => ordered[i]!.entitlements ?? {};
  const grantsSummary = (i: number) => {
    const g = entFor(i).grants ?? [];
    if (g.length === 0) return i === 0 ? 'Free templates only' : '—';
    const lifetime = g.filter((x) => x.lifetime).map((x) => x.feature);
    const period = g.filter((x) => !x.lifetime);
    const parts: string[] = [];
    if (lifetime.length) parts.push('Lifetime (chosen resume): PDF, DOCX, Pro templates');
    if (period.length) parts.push(`${period[0]?.days ?? 30}-day account extras: tailoring & cover letter`);
    if (ordered[i]!.kind === 'subscription') return 'While Pro access is active: styled PDF, DOCX, Pro templates, tailoring & cover letters';
    return parts.join('; ');
  };

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-6 dark:border-slate-800 dark:bg-slate-900">
      <h2 className="text-xl font-bold">Side-by-side plan comparison (live from database)</h2>
      <p className="mt-1 text-xs text-slate-500">{ordered.length} active plans from our database plans table. Exact renewal/pass terms appear on the purchase cards.</p>
      <div className="mt-4 overflow-x-auto">
        <table className="w-full min-w-[760px] border-collapse text-left text-xs [&_th]:border-b [&_th]:p-2.5 [&_th]:font-semibold [&_td]:border-b [&_td]:p-2.5 dark:[&_th]:border-slate-700 dark:[&_td]:border-slate-800">
          <thead>
            <tr>
              <th className="text-slate-500">Feature</th>
              {displays.map((d) => (
                <th key={d.code}>
                  <span className="block text-sm">{d.name}</span>
                  <span className="block text-base font-extrabold text-[#1D4ED8]">{d.priceLabel} <span className="text-[11px] font-normal text-slate-500">{d.priceUnitLabel}</span></span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            <tr>
              <td className="font-medium">Active resume limit</td>
              {displays.map((d) => (
                <td key={d.code}>
                  {d.code === 'premium_download' ? 'Uses your existing 1 resume (linked unlock)' : `${d.resumeLimit ?? '—'} resume${d.resumeLimit === 1 ? '' : 's'}`}
                </td>
              ))}
            </tr>
            <tr>
              <td className="font-medium">Basic PDF download (clean ATS layout)</td>
              {displays.map((d) => <td key={d.code}>Included</td>)}
            </tr>
            <tr>
              <td className="font-medium">Styled PDF, DOCX &amp; template unlock</td>
              {displays.map((_, i) => <td key={i} className="max-w-[200px]">{grantsSummary(i)}</td>)}
            </tr>
            <tr>
              <td className="font-medium">Light AI credits</td>
              {displays.map((d, i) => <td key={d.code}>{entFor(i).lightCredits ?? d.lightCredits}{entFor(i).creditReset === 'monthly' ? ' / month' : entFor(i).creditReset === 'once' ? ' (once on free account)' : ' (once with order)'}</td>)}
            </tr>
            <tr>
              <td className="font-medium">Deep AI runs</td>
              {displays.map((_, i) => <td key={i}>{entFor(i).deepCredits ?? 0}{entFor(i).creditReset === 'monthly' ? ' / month' : ''}</td>)}
            </tr>
            <tr>
              <td className="font-medium">Renewal / access period terms</td>
              {displays.map((d) => <td key={d.code} className="max-w-[200px] leading-relaxed">{d.termsLine}</td>)}
            </tr>
            <tr>
              <td className="font-medium">Final price (GST status)</td>
              {displays.map((d) => <td key={d.code}>{d.priceLabel} · {gstRegistered ? 'GST applicable as configured' : `${formatPaiseInr(0)} GST (operator not GST-registered)`}</td>)}
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );
}
