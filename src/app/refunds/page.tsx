import type { Metadata } from 'next';
import Link from 'next/link';
import { ProsePage } from '@/components/public/marketing-shell';
import { Alert } from '@/components/ui/alert';
import { getPublicBusinessInfo } from '@/lib/settings';
import { POLICY_VERSION } from '@/lib/legal';
import { publicMetadata } from '@/lib/seo';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = publicMetadata({
  title: 'Refund & Cancellation Policy — Clear 7-Day and Duplicate Rules',
  description: 'Exact refund rules enforced by QueensGuard server code: 7 days full if nothing downloaded, verified extra duplicate charges auto-refunded keeping unlock, technical failures reviewed by an admin.',
  path: '/refunds',
});

export default async function RefundsPage() {
  const biz = await getPublicBusinessInfo();
  return (
    <ProsePage
      title="Refund &amp; Cancellation Policy"
      subtitle="The exact rules written in our server code (decideRefundEligibility and POST /api/refunds/request) — not marketing words that change when you ask."
      updated={POLICY_VERSION}
    >
      <Alert variant="success" title="The short version">
        7 days full refund if nothing from that purchase was downloaded · Verified extra duplicate charges refunded in full automatically (original unlock stays) · Technical failures reviewed by an admin · Normal full refunds revoke the entitlements from that order.
      </Alert>

      <section>
        <h2>1. Eligibility table (exactly what our server code decides)</h2>
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs sm:text-sm [&_th]:border [&_th]:border-slate-300 [&_th]:bg-slate-100 [&_th]:p-2 [&_td]:border [&_td]:border-slate-300 [&_td]:p-2 dark:[&_th]:border-slate-700 dark:[&_td]:border-slate-700">
            <thead>
              <tr>
                <th>Situation</th>
                <th>Condition</th>
                <th>Outcome enforced by code</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td><strong>7-day window, nothing downloaded</strong> (<code>nothing_downloaded</code> or <code>other</code>)</td>
                <td>Within 7 days of payment capture AND <code>downloaded_at</code> is not set on that order (and payment not already fully refunded)</td>
                <td><strong>Automatic full refund</strong> — processed via gateway; entitlements granted by that order are revoked.</td>
              </tr>
              <tr>
                <td><strong>Outside 7 days (nothing downloaded)</strong></td>
                <td>More than 7 days after payment capture</td>
                <td><strong>Not auto-refunded</strong> — refund form returns error <code>OUTSIDE_7_DAY_WINDOW</code> (HTTP 422). You may still raise a billing question via our <Link href="/contact?category=refund" className="text-[#1D4ED8] underline">contact form</Link> or email support, but refund is not guaranteed.</td>
              </tr>
              <tr>
                <td><strong>After download (7-day rule)</strong></td>
                <td>Order has recorded <code>downloaded_at</code> (paid-feature download), whichever reason <code>nothing_downloaded</code> or <code>other</code> was chosen</td>
                <td><strong>Not auto-refunded</strong> — refund form returns error <code>DOWNLOADED_OUTSIDE_AUTO_RULE</code> (HTTP 422). Choose <strong>Technical problem</strong> only if a genuine technical failure broke your download.</td>
              </tr>
              <tr>
                <td><strong>Extra duplicate payment</strong> (<code>duplicate</code>)</td>
                <td>Server confirms this payment is a later captured charge on an order that already had an earlier captured payment (or our system detected multiple captures automatically)</td>
                <td><strong>Automatically refunded in full</strong> for the extra charge — even if you downloaded, and <strong>without revoking</strong> your valid original unlock or marking the order refunded (via <code>record_duplicate_payment_refund</code>). Selecting “duplicate” on a single/original payment returns <code>NOT_A_DUPLICATE_CHARGE</code> (422).</td>
              </tr>
              <tr>
                <td><strong>Technical failure</strong> (<code>technical_failure</code>)</td>
                <td>Export or paid feature failed because of our system, even if <code>downloaded_at</code> was recorded or it is past 7 days</td>
                <td><strong>Sent to an admin for manual review</strong> — a refund row (<code>requested</code>) and linked support ticket are created; reason and decision are recorded in the audit log. Only an admin approval issues the refund.</td>
              </tr>
              <tr>
                <td><strong>Unpaid, pending or failed payments</strong></td>
                <td>Payment status is not <code>captured</code> or <code>partially_refunded</code> (e.g. abandoned or failed checkout)</td>
                <td><strong>Not refundable</strong> — returns <code>PAYMENT_NOT_CAPTURED</code>. Unpaid orders do not unlock anything.</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <section>
        <h2>2. What counts as a “download” from a paid order?</h2>
        <p>When you download a file that uses a paid feature (a Pro-styled template PDF, a DOCX file, or a cover letter PDF/DOCX export), our server records <code>downloaded_at</code> on the paid order(s) that granted that feature (and updates <code>last_downloaded_at</code> on the linked resume).</p>
        <p>Downloading the free basic PDF layout using your free allowance is not a paid-feature download and does not stamp a paid order as downloaded. This is recorded by our server, not taken on your word.</p>
      </section>

      <section>
        <h2>3. What happens after a normal full refund is processed?</h2>
        <ul>
          <li><strong>Entitlements from that order are revoked</strong> by our database function (<code>apply_refund_result</code>): fixed-term passes linked to that order are cancelled and order-level unlocks are revoked.</li>
          <li><strong>Your resume data is not deleted.</strong> You can still open, edit and download free basic PDF of your resumes.</li>
          <li><strong>Duplicate-capture refunds are different:</strong> they refund the extra payment row only and deliberately leave your original paid order and its entitlements intact.</li>
          <li><strong>Gateway timing:</strong> refunds go back through Razorpay to your original payment method. Once recorded with status <code>processed</code> on our side, bank/UPI/card settlement times depend on your bank.</li>
        </ul>
      </section>

      <section>
        <h2>4. How to request a refund (takes about 1 minute)</h2>
        <ol>
          <li>Sign in to your non-anonymous account and open <Link href="/app/billing">Billing &amp; subscriptions</Link>.</li>
          <li>Open the Refunds section, choose the payment and a reason category (<code>nothing_downloaded</code>, <code>duplicate</code>, <code>technical_failure</code> or <code>other</code>).</li>
          <li>Write a short explanation of 10–900 characters, review the summary and confirm. You cannot submit a second request while another refund on that payment is already open (requested, approved or processing).</li>
          <li>You immediately see whether it was processed automatically (<code>outcome: &quot;processed&quot;</code>), queued for admin review (<code>outcome: &quot;manual_review&quot;</code>), or why eligibility did not pass.</li>
        </ol>
        <p>If you cannot log in or prefer email, write to <a href={`mailto:${biz.supportEmail}`}>{biz.supportEmail}</a> from the email address on your account with your payment reference (never send card PINs or CVV). For escalations, contact our Grievance Officer at <a href={`mailto:${biz.grievanceEmail}`}>{biz.grievanceEmail}</a> or use our <Link href="/contact?category=refund" className="text-[#1D4ED8] underline">contact form</Link>.</p>
      </section>

      <section>
        <h2>5. Cancelling vs refunding</h2>
        <p><strong>Cancellation</strong> stops future auto-debits on recurring AutoPay subscriptions (2 clicks on Billing) — it does not by itself refund a payment already made. <strong>Refunds</strong> return money already paid according to the rules above. Non-renewing fixed-term passes never auto-debit again.</p>
        <p>Operator: {biz.operator}. {biz.gstRegistered ? 'GST details on invoices follow our billing settings; refund handling follows applicable tax rules.' : 'No GST is charged as we are not GST-registered under current settings.'}</p>
      </section>
    </ProsePage>
  );
}
