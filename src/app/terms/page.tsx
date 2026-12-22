import type { Metadata } from 'next';
import Link from 'next/link';
import { ProsePage } from '@/components/public/marketing-shell';
import { getPublicBusinessInfo, getPlansFromDb } from '@/lib/settings';
import { formatPaiseInr } from '@/lib/billing/pricing';
import { POLICY_VERSION } from '@/lib/legal';
import { publicMetadata } from '@/lib/seo';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = publicMetadata({
  title: 'Terms of Service — QueensGuard Resume',
  description: 'Terms governing use of QueensGuard Resume — accurate claims, honesty attestation, billing, plan scopes, V2 items and liability boundaries.',
  path: '/terms',
});

export default async function TermsPage() {
  const biz = await getPublicBusinessInfo();
  const plans = await getPlansFromDb(false);

  return (
    <ProsePage
      title="Terms of Service"
      subtitle={`The rules for using ${biz.operator}’s resume builder, written in plain English.`}
      updated={POLICY_VERSION}
    >
      <section>
        <h2>1. Agreement &amp; eligibility (18+)</h2>
        <p>By creating an account or downloading files using QueensGuard Resume (“the Service”, operated by {biz.operator}, {biz.launchDomain}), you agree to these Terms and our <Link href="/privacy">Privacy Notice</Link> and <Link href="/refunds">Refund Policy</Link>. You confirm that you are at least {biz.minimumAge} years old and legally capable of entering a contract in India. Guests using local storage or anonymous guest sessions are bound by these same Terms.</p>
      </section>

      <section>
        <h2>2. Your responsibility for truth in your resume</h2>
        <p>You are the sole owner and author of your resume. You must ensure that employers, job titles, dates of employment, educational qualifications, degrees, skills, certificates and numbers you include in your final PDF or DOCX are true and that you are entitled to share them.</p>
        <p>Before exporting any file from the editor, you must tick the accuracy attestation checkbox confirming your details are accurate. This attestation is recorded with the export record (<code>attested=true</code>, timestamp). Do not use this Service to fabricate credentials, impersonate another person, forge employer letters or submit fraudulent applications.</p>
      </section>

      <section>
        <h2>3. AI suggestions are drafts — never guarantees</h2>
        <p>Our Service offers deterministic code-based ATS scoring and optional AI writing assistance from third-party models. AI-generated suggestions are <strong>draft proposals only</strong>. Even with our fact-checking validator, AI can misunderstand phrasing or produce awkward wording — you must review each diff before applying it and read the final document before downloading or sending it to any employer.</p>
        <p>No ATS score, keyword match percentage or suggestion guarantees a shortlist, interview or employment offer. See the <Link href="/blog/ats-score-explained-honestly">ATS explanation guide</Link>.</p>
      </section>

      <section>
        <h2>4. Plans, entitlements, scope and lifetime meaning</h2>
        <p>All prices are stored and read from our database (<code>plans</code> table) in Indian Rupees (INR, paise). At this moment, active plan entries and their database prices are:</p>
        <ul>
          {plans.map((p) => (
            <li key={p.id}><strong>{p.name}:</strong> {formatPaiseInr(p.price_paise)} — kind: {p.kind}{p.duration_days ? <code>, base duration ${p.duration_days} days</code> : ''}{p.billing_interval ? <code> (billing interval: ${p.billing_interval})</code> : ''}</li>
          ))}
        </ul>
        <ul>
          <li><strong>Manual editing &amp; free PDF:</strong> typing, editing and basic PDF export on free layout are free (subject to our fair-use limits such as free-plan resume limit of 1 active cloud resume per account).</li>
          <li><strong>“Lifetime” on Premium Resume Download:</strong> means for the lifetime of this product, on the <strong>one specific resume</strong> you select and link to the purchase, PDF and DOCX re-downloads with the unlocked features (<code>premium_pdf</code>, <code>docx_download</code>, <code>premium_templates</code> granted with <code>lifetime: true</code> in DB) remain unlocked for that resume’s ID. Deleting that resume permanently and creating a new resume is not the same resume ID. If the product is ever discontinued permanently, lifetime cannot outlive the product’s existence.</li>
          <li><strong>30-day extras on Premium Resume Download:</strong> extra account-level features shown on the card (<code>tailoring</code> and <code>cover_letter</code> lasting for the period stated in DB <code>grants</code> and <code>duration_days</code> — currently 30 days) last for that stated period, NOT lifetime, even though PDF/DOCX/style unlock on the chosen resume is lifetime.</li>
          <li><strong>Pro Monthly / Pro Annual:</strong> entitlements apply for the active period (<code>untilPeriodEnd</code>). Once a Pro subscription or pass expires (without renewal), account-wide styled PDF/DOCX/template benefits end, while resumes remain yours to edit and export via the free basic PDF layout. Starter AI credits are granted once per signup (with guest conversion topped up to lifetime 15 — see below), whereas subscription credits are granted monthly.</li>
          <li><strong>Guest credits to free credits rule:</strong> an anonymous guest starts with 5 light AI credits (from 5 granted at creation); after converting to a non-anonymous account, our database trigger tops up light credits by +10 up to a lifetime free allowance of 15 — you never accumulate 5 + 15 = 20 by upgrading.</li>
          <li><strong>Credit resets:</strong> monthly credits (<code>creditReset: 'monthly'</code>) refresh each billing month to the plan’s monthly amount and do not roll over into unlimited balances. One-time plan credits (<code>creditReset: 'none'</code>) are added once when paid.</li>
        </ul>
      </section>

      <section>
        <h2>5. Payments, AutoPay vs fixed-term passes and cancellation</h2>
        <p>Payments are processed by Razorpay (or by the transparent local test simulator in non-production environments only when live Razorpay keys are absent — simulator charges carry <code>is_test=true</code>, move no real money and do not appear in revenue). You must have a verified email address on your non-anonymous account before buying a plan.</p>
        <p><strong>AutoPay vs non-renewing passes:</strong> we never assume auto-renewal silently. A subscription plan only uses recurring auto-debit when Razorpay plan IDs are configured, the feature flag is on and live Razorpay is configured. Otherwise we sell it transparently as a <strong>non-renewing fixed-term pass</strong> (e.g. 30-day or 365-day access that simply ends and never charges your card again). The exact text (<code>termsLine</code> and <code>renewalLabel</code>) is shown on the plan card and at checkout.</p>
        <p><strong>Cancelling:</strong> go to <Link href="/app/billing">Billing</Link> → Cancel subscription → Confirm cancel (2 clicks). For recurring subscriptions, your access continues until <code>current_period_end</code>. Non-renewing passes do not need cancellation.</p>
      </section>

      <section>
        <h2>6. What is [V2] or not included</h2>
        <p>Items labelled [V2] on our pages — institutional college dashboards (<Link href="/org" className="underline">/org</Link> is an interest/pilot page only), international card payments, the eight AI career tools listed on <Link href="/app/tools" className="underline">/app/tools</Link> (LinkedIn optimiser, professional bio generator, job application email tool, interview questions pack, resignation letter tool, salary negotiation email tool, Indic Hindi/Assamese/Bengali translation, and portfolio content generator — all 8 are disabled on that page and our API rejects those task names with UNKNOWN_AI_TASK), coupons/referrals roadmap classification (referrals run early only while the referrals_enabled flag is ON and are governed by their own live rules), FAQ AI auto-replies, and public API access — are <strong>not part of what you are buying today</strong> and are never included as promised deliverables in our MVP pricing plans.</p>
      </section>

      <section>
        <h2>7. Acceptable use &amp; limits</h2>
        <ul>
          <li>Do not attempt to bypass rate limits, entitlements, coupon minimums, CSRF protection or security checks, scrape user data, upload malware/macros, or abuse guest sessions to farm free credits or spam support.</li>
          <li>Do not copy or distribute paid layouts for resale or scrape our codebase.</li>
          <li>Do not treat generated resume text as legal, tax or immigration advice.</li>
        </ul>
      </section>

      <section>
        <h2>8. Suspensions, service availability and liability</h2>
        <p>We may suspend accounts engaging in fraud (for example, abusive chargeback fraud combined with false claims, payment fraud, or automated abuse) via an admin action recorded in our audit log with a reason. Admin role access requires MFA and reasoned logging.</p>
        <p>We work to keep the Service reliable but do not guarantee uninterrupted availability of third-party model providers, internet links or payment networks. You should keep your own local backup copies (we provide free JSON data export and PDF downloads). Nothing in these Terms limits rights or remedies that cannot lawfully be excluded under applicable consumer law in India, including the Consumer Protection Act, 2019. Any dispute is subject to the applicable courts in India.</p>
      </section>

      <section>
        <h2>9. Changes to terms &amp; contact</h2>
        <p>Material changes will be reflected on this page with an updated date and version identifier (<code>POLICY_VERSION: {POLICY_VERSION}</code>). Questions: <a href={`mailto:${biz.supportEmail}`}>{biz.supportEmail}</a> · Grievances: <a href={`mailto:${biz.grievanceEmail}`}>{biz.grievanceEmail}</a>.</p>
      </section>
    </ProsePage>
  );
}
