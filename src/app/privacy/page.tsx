import type { Metadata } from 'next';
import Link from 'next/link';
import { ProsePage } from '@/components/public/marketing-shell';
import { Alert } from '@/components/ui/alert';
import { getPublicBusinessInfo } from '@/lib/settings';
import { POLICY_VERSION, AI_CONSENT_PROVIDER_DETAILS } from '@/lib/legal';
import { publicMetadata } from '@/lib/seo';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = publicMetadata({
  title: 'Privacy Notice — How QueensGuard Handles Your Resume Data',
  description: 'Plain-language privacy notice covering consent, AI providers, retention periods, cookies, account deletion and grievance contact.',
  path: '/privacy',
});

export default async function PrivacyPage() {
  const biz = await getPublicBusinessInfo();
  return (
    <ProsePage
      title="Privacy Notice"
      subtitle={`How ${biz.operator} collects, uses, protects and deletes your personal data when you use QueensGuard Resume.`}
      updated={POLICY_VERSION}
    >
      <Alert variant="info">
        Summary in one breath: your resume belongs to you. We never sell your resume data to advertisers, never show it on public searchable pages, and manual editing/exports work without external AI providers. Consents are granular and withdrawable in <Link href="/app/settings">Settings</Link>.
      </Alert>

      <section>
        <h2>1. Who we are and how to reach us</h2>
        <p>Operator: <strong>{biz.operator}</strong>. Official domain: <strong>{biz.launchDomain}</strong>. Privacy and support queries can be sent to <a href={`mailto:${biz.supportEmail}`}>{biz.supportEmail}</a>, and data protection complaints or grievances can be escalated to our Grievance contact at <a href={`mailto:${biz.grievanceEmail}`}>{biz.grievanceEmail}</a> or via our <Link href="/contact?category=grievance">Contact form</Link>.</p>
        <p>Postal address: {biz.postalAddress ? biz.postalAddress : 'Not yet configured in public business settings — published here from app_settings.public_business.postalAddress before payment gateway activation. For all privacy requests, email or support ticket is the active channel.'}</p>
      </section>

      <section>
        <h2>2. What data we collect</h2>
        <ul>
          <li><strong>Account data:</strong> email address, name, country/locale, account creation date, role (user/admin), age-confirmation flag (you confirm you are 18 or older), and hashed passwords managed by our authentication provider (Supabase Auth — we never store your plain password).</li>
          <li><strong>Resume &amp; career data you enter or upload:</strong> contact details on your resume, education, work history, projects, skills, achievements, job descriptions you paste, cover letters and Fact Ledger items (you choose what to include — you do not have to put Aadhaar, PAN or full home address on your resume).</li>
          <li><strong>Original upload files:</strong> PDF or DOCX files you upload for import (stored in private Supabase Storage buckets, served via short-lived signed URLs — deleted automatically by retention jobs within 24 hours).</li>
          <li><strong>Payments &amp; billing records:</strong> order ID, plan ID, amount in paise, payment status, Razorpay payment/order/subscription IDs, invoice numbers and refund status. We do <strong>not</strong> see or store your full card number, CVV or UPI PIN — payment details go directly to Razorpay’s hosted checkout.</li>
          <li><strong>Consent &amp; audit records:</strong> timestamps of when you granted or withdrew consent for a specific purpose (AI processing for a named provider, marketing emails, terms acceptance, etc.) along with policy version.</li>
          <li><strong>Technical logs &amp; security data:</strong> hashed IP/network identifiers for rate limits (such as 1 ATS check per day on the public free tool, 1 cover letter per day, 5 contact tickets per day), CSRF origin checks, error codes, and audit logs of admin actions. Browser local storage saves drafts on your own device so you don’t lose work when offline.</li>
        </ul>
      </section>

      <section>
        <h2>3. AI processing — separate, explicit and withdrawable</h2>
        <p>AI processing consent is kept <strong>separate</strong> from account terms and from marketing emails. Nothing is pre-ticked. When you first use an external AI provider for a task, a consent card names the exact provider and the data categories sent:</p>
        <ul>
          {Object.values(AI_CONSENT_PROVIDER_DETAILS).map((p) => (
            <li key={p.label}><strong>{p.label}:</strong> {p.regionNote}</li>
          ))}
        </ul>
        <p>Only the relevant resume sections/facts and, where applicable, the job description are sent for the task you requested — not your password, payment records or full account history. Our servers enforce per-user rate limits and a daily spend cap; once exhausted or if you withdraw consent, AI suggestions pause and manual editing continues.</p>
        <p><strong>Rule-based tools do not call external AI:</strong> our deterministic ATS scorer (<code>scoreResume</code>) and our rule-based cover letter builder run locally on our server and do not send your text to Gemini, OpenAI or Anthropic. Wherever we use them, we label them honestly (“rule-based” / “deterministic”, 0 AI credits).</p>
        <p>You can withdraw AI consent for one provider or all providers anytime in <Link href="/app/settings">Settings</Link> → AI Consent. Withdrawal stops future AI calls immediately; it does not delete work you already created.</p>
      </section>

      <section>
        <h2>4. Retention schedule (applied by automated jobs)</h2>
        <ul>
          <li><strong>Original uploaded files:</strong> deleted within <strong>24 hours</strong> of upload (extracted draft text lives only inside your own resume drafts unless you discard it).</li>
          <li><strong>Anonymous guest accounts:</strong> expire after <strong>30 days</strong> from creation (unless upgraded to a permanent account — converting clears the expiry date).</li>
          <li><strong>Deleted resumes:</strong> soft-deleted for <strong>7 days</strong> so you can restore them from your dashboard; purged after that 7-day window.</li>
          <li><strong>Deleted accounts:</strong> deletion enters a <strong>7-day</strong> undo period (<code>deletion_pending</code>). You can cancel deletion during that window in Settings. After 7 days, scheduled purge removes your resumes, versions, cover letters, uploaded files, credits and login identity. See <Link href="/delete-account">Delete Account</Link>.</li>
          <li><strong>AI usage metadata:</strong> task/cost/rate-limit accounting metadata is retained up to <strong>180 days</strong> (and capped/scoped without resume prose where designed as metadata-only).</li>
          <li><strong>Exports you generate:</strong> generated download files stored in private <code>exports</code> bucket expire after 7 days (<code>expires_at</code>).</li>
          <li><strong>Backups:</strong> retained for up to <strong>30 days</strong> by the database provider.</li>
          <li><strong>Minimal financial ledger records:</strong> invoices/payments/refund amounts retained only as required by applicable Indian tax and accounting laws. When an account is purged, foreign-key <code>SET NULL</code> behaviour detaches these records from your <code>user_id</code> (<code>invoices</code>, <code>payments</code>, <code>refunds</code> — note: <code>orders</code> rows cascade with profile deletion while tax invoice records kept by law have <code>user_id</code> set to NULL). Support tickets belonging to the deleted user are removed by our purge routine (<code>purgeSingleUser</code> deletes <code>support_tickets</code> rows for that <code>user_id</code>, and the DB foreign-key backstop is <code>SET NULL</code>).</li>
        </ul>
      </section>

      <section>
        <h2>5. Cookies, local storage and third-party scripts</h2>
        <p>We use essential session cookies for sign-in (<code>sb-qg-auth</code>) — strictly necessary for authenticated pages and protected with CSRF origin checks. Strict Content-Security-Policy nonces are applied to every page. Analytics scripts and ad trackers are not baked into resume editing.</p>
        <p>Optional third-party widgets load only when configured on the server: Razorpay Checkout (for payments, <code>checkout.razorpay.com</code>), Cloudflare Turnstile (bot protection on public forms when its keys are configured, <code>challenges.cloudflare.com</code>), and external AI providers only after you consent. Marketing email consent is unticked by default, and withdrawing it in Settings never affects your paid plan.</p>
      </section>

      <section>
        <h2>6. Your rights (consistent with India’s Digital Personal Data Protection Act, 2023 principles)</h2>
        <ul>
          <li><strong>Access &amp; summary:</strong> download a copy of your profile, resumes, cover letters, orders, consents and subscriptions anytime in Settings → Export my data (a machine-readable JSON file).</li>
          <li><strong>Correction:</strong> edit your profile name and every resume field directly in the app; change your password via Forgot Password.</li>
          <li><strong>Erasure:</strong> delete individual resumes (7-day undo, then purge) or your entire account in Settings or <Link href="/delete-account">/delete-account</Link>.</li>
          <li><strong>Withdraw consent:</strong> one-click withdrawal of AI processing, marketing emails or analytics purposes in Settings.</li>
          <li><strong>Grievance redressal:</strong> write to <a href={`mailto:${biz.grievanceEmail}`}>{biz.grievanceEmail}</a> — grievance-category tickets are created with high priority in our support queue. You may also approach the Data Protection Board of India or relevant authorities if unresolved.</li>
        </ul>
      </section>

      <section>
        <h2>7. Security measures and age limit</h2>
        <p>Row-Level Security (RLS) in PostgreSQL restricts users to their own rows; privileged actions use server-side service-role clients never exposed to browsers. Admin roles require a database <code>admin</code> role and two-factor authentication (AAL2, enforced while <code>admin_mfa_required=true</code>), plus mandatory reasoned audit logs that cannot be edited or deleted. Uploaded archives are inspected for macros and ZIP bombs.</p>
        <p>This service is only for people aged <strong>18 or older</strong>. If you are under 18, please do not create an account or enter personal data.</p>
      </section>
    </ProsePage>
  );
}
