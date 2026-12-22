import type { Metadata } from 'next';
import Link from 'next/link';
import { ProsePage } from '@/components/public/marketing-shell';
import { DeleteAccountPanel } from '@/components/public/delete-account-panel';
import { getPublicBusinessInfo } from '@/lib/settings';
import { POLICY_VERSION } from '@/lib/legal';
import { publicMetadata } from '@/lib/seo';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = publicMetadata({
  title: 'Delete Your Account & Data — Instructions and Live Deletion Form',
  description: 'Permanently delete your QueensGuard account and resumes. 7-day grace period with undo, exact list of data removed vs minimal retained legal records.',
  path: '/delete-account',
});

export default async function DeleteAccountPage() {
  const biz = await getPublicBusinessInfo();
  return (
    <ProsePage
      title="Delete your account & data"
      subtitle="Clear, step-by-step deletion instructions plus a live deletion form on this page. No tricks, no dark patterns."
      updated={POLICY_VERSION}
    >
      <DeleteAccountPanel />

      <section>
        <h2>What happens step by step when you confirm deletion</h2>
        <ol>
          <li><strong>Step 1 — 7-day safety window begins:</strong> Our server sets your profile status to <code>deletion_pending</code>, records <code>deletion_requested_at</code> and <code>scheduled_deletion_at</code> (7 days ahead), and turns off marketing emails (<code>marketing_opt_in = false</code>). Doing this requires typing <code>DELETE</code> and providing your password (or signing in within the last 10 minutes).</li>
          <li><strong>Step 2 — You can still undo:</strong> Sign in during those 7 days and click <strong>Cancel deletion</strong> (on the banner in <Link href="/app/settings">Settings</Link> or above on this page). Your resumes, cover letters, credits and settings are restored.</li>
          <li><strong>Step 3 — Permanent purge:</strong> After 7 days, our scheduled retention job permanently deletes your <code>auth.users</code> login record. Database foreign-key cascades delete your profile, resumes, resume versions, cover letters, entitlements, subscriptions, consent rows, orders, ATS reports, job descriptions, AI credits/metadata, exports and version links.</li>
        </ol>
      </section>

      <section>
        <h2>Minimal records that are unlinked or retained by law</h2>
        <p>Under database rules we audited directly against the live PostgreSQL schema, a few tables have foreign-key <code>ON DELETE SET NULL</code> instead of cascade, so they stay detached from your identity for legal/bookkeeping reasons:</p>
        <ul>
          <li><strong>Invoices, payments, refunds:</strong> <code>invoices.user_id</code>, <code>payments.user_id</code> and <code>refunds.user_id</code> become NULL automatically on user deletion — payment rows are never manually deleted, and <code>purgeSingleUser</code> overwrites invoice <code>buyer_snapshot</code> name to “Account erased” before deleting the login, so invoice records kept for tax law no longer contain your personal buyer name.</li>
          <li><strong>Support tickets:</strong> our retention purge deletes <code>support_tickets</code> belonging to your deleted <code>user_id</code> (with <code>ON DELETE SET NULL</code> as the database backstop).</li>
          <li><strong>Immutable audit logs:</strong> high-level admin action metadata (reason, action name, timestamps) is append-only by design and references the actor only while that record exists.</li>
          <li><strong>Backups:</strong> encrypted backups roll off within 30 days.</li>
        </ul>
      </section>

      <section>
        <h2>What if I am a guest or cannot log in?</h2>
        <ul>
          <li><strong>Forgot password:</strong> Reset it at <Link href="/forgot-password">Forgot password</Link> using the email you registered with, then sign in above.</li>
          <li><strong>Email-only deletion request:</strong> If you cannot regain access to your account, email <a href={`mailto:${biz.grievanceEmail}`}>{biz.grievanceEmail}</a> (or <a href={`mailto:${biz.supportEmail}`}>{biz.supportEmail}</a>) <strong>from your registered email address</strong> with the subject “Account deletion request”. We verify ownership by matching your registered email before permanently deleting the account.</li>
          <li><strong>Why no instant anonymous form?</strong> A public form that deletes any account by typing an email address would let strangers destroy each other’s resumes — so identity verification is mandatory.</li>
          <li><strong>Guests without an email:</strong> Anonymous guest profiles expire and are purged after 30 days. You can also sign out on your device to end the session on that browser.</li>
        </ul>
      </section>
    </ProsePage>
  );
}
