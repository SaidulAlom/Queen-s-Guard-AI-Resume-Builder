import 'server-only';
import { createAdminSupabaseClient } from '@/lib/supabase/server';
import { getStorageAdapter, type StorageBucket } from '@/lib/storage/adapter';
import { getAppSettingValue, isFeatureEnabled } from '@/lib/settings';
import { isEmailConfigured, sendTransactionalEmail } from '@/lib/email/resend';
import { getRazorpayInstance, isRazorpayLiveConfigured } from '@/lib/billing/checkout';
import { executeAutoRefundForPayment } from '@/lib/billing/refund-runner';

interface ClaimedJob {
  id: string;
  type: string;
  payload: Record<string, unknown>;
  attempts: number;
  max_attempts: number;
}

export interface JobRunSummary {
  claimed: number;
  succeeded: number;
  failed: number;
  emailSkippedNotConfigured: number;
  errorCodes: Record<string, number>;
}

const EMAIL_JOB_TYPES = new Set([
  'send_welcome',
  'send_payment_email',
  'send_account_deletion_email',
  'send_subscription_cancelled_email',
  'renewal_reminder_email',
  'dunning_email',
]);

function startOfTodayIstIso(): string {
  const now = new Date();
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(now);
  const y = parts.find((p) => p.type === 'year')?.value || '2026';
  const m = parts.find((p) => p.type === 'month')?.value || '01';
  const d = parts.find((p) => p.type === 'day')?.value || '01';
  return new Date(`${y}-${m}-${d}T00:00:00+05:30`).toISOString();
}

function istDateKey(): string {
  return startOfTodayIstIso().slice(0, 10);
}

async function lookupUserEmail(userId: string): Promise<string | null> {
  try {
    const admin = createAdminSupabaseClient();
    const { data } = await admin.auth.admin.getUserById(userId);
    return data?.user?.email ?? null;
  } catch {
    return null;
  }
}

async function handleEmailJob(job: ClaimedJob): Promise<'sent' | 'skipped_no_provider'> {
  if (!isEmailConfigured()) return 'skipped_no_provider';
  const admin = createAdminSupabaseClient();
  const payload = job.payload;
  let to: string | null = null;
  let subject = 'An update from QueensGuard Resume AI';
  let body = '';

  if (typeof payload.to === 'string' && payload.to.includes('@')) to = payload.to;
  else if (typeof payload.userId === 'string') to = await lookupUserEmail(payload.userId);

  if (job.type === 'send_payment_email') {
    const paymentId = typeof payload.paymentId === 'string' ? payload.paymentId : null;
    let invoiceId = typeof payload.invoiceId === 'string' ? payload.invoiceId : null;
    let userId: string | null = typeof payload.userId === 'string' ? payload.userId : null;
    if (paymentId) {
      const { data: inv } = await admin.from('invoices').select('id, number, total_paise, user_id').eq('payment_id', paymentId).maybeSingle();
      if (inv) {
        invoiceId = inv.id;
        userId = userId ?? inv.user_id;
        subject = `Your QueensGuard invoice ${inv.number}`;
        body = `Thank you! Invoice ${inv.number} (total INR ${(inv.total_paise / 100).toFixed(2)}) is now available to download from Billing in your account.`;
      }
    }
    if (!to && userId) to = await lookupUserEmail(userId);
    void invoiceId;
  } else if (job.type === 'send_welcome') {
    subject = 'Welcome to QueensGuard Resume AI';
    body = 'Welcome! Two quick tips: 1) Add one real achievement per role with any true number you can stand behind. 2) Tailor to real job descriptions without inventing skills — every suggestion needs your Accept.';
  } else if (job.type === 'send_account_deletion_email') {
    subject = 'Your QueensGuard account deletion is scheduled';
    body = `Deletion is scheduled for ${String(payload.scheduledFor ?? '7 days from request')}. Sign in and open Settings to cancel within your 7-day undo window.`;
  } else if (job.type === 'send_subscription_cancelled_email') {
    subject = 'Your QueensGuard plan will not renew';
    body = `Cancellation confirmed — no further charges. Your access continues until ${String(payload.periodEnd ?? 'the end of your current billing period')}.`;
  } else if (job.type === 'renewal_reminder_email') {
    subject = 'Your QueensGuard plan renews in 3 days';
    body = 'Your plan renews in about 3 days. You can cancel anytime in two clicks on https://resume.queensguard.tech/app/billing.';
  } else if (job.type === 'dunning_email') {
    const day = String(payload.dayOffset ?? '0');
    subject = 'Payment issue with your QueensGuard plan';
    body = `We could not collect your subscription payment (day ${day} reminder). Please update your payment method at https://resume.queensguard.tech/app/billing so you do not lose access after the grace period.`;
  }

  if (!to) throw new Error('EMAIL_RECIPIENT_MISSING');
  await sendTransactionalEmail({ to, subject, text: body });
  return 'sent';
}

async function handleDurableJob(job: ClaimedJob): Promise<void> {
  const admin = createAdminSupabaseClient();
  const p = job.payload;

  if (job.type === 'auto_refund_payment') {
    const pid = typeof p.paymentId === 'string' ? p.paymentId : '';
    if (!pid) throw new Error('JOB_PAYLOAD_MISSING');
    const res = await executeAutoRefundForPayment(pid, String(p.reason || 'duplicate_charge'));
    if (!res.ok) throw new Error(res.reason || 'AUTO_REFUND_FAILED');
    return;
  }

  if (job.type === 'process_referral') {
    const refId = typeof p.referralId === 'string' ? p.referralId : '';
    if (!refId) throw new Error('JOB_PAYLOAD_MISSING');
    const { data: ref } = await admin.from('referrals').select('id, referrer_id, referred_id, status, reward_credits, reward_request_id, refund_hold_until, first_order_id').eq('id', refId).maybeSingle();
    if (!ref || ref.status === 'rewarded' || ref.status === 'rejected') return;
    const flagsOn = await isFeatureEnabled('referrals_enabled', false);
    if (!flagsOn) return; // Keep qualified on hold until referrals feature is enabled by operator.
    if (ref.referrer_id === ref.referred_id) {
      await admin.from('referrals').update({ status: 'rejected' }).eq('id', ref.id);
      return;
    }
    if (ref.refund_hold_until && Date.parse(ref.refund_hold_until) > Date.now()) return; // Still inside 7-day refund window.
    if (ref.first_order_id) {
      const { data: ord } = await admin.from('orders').select('status').eq('id', ref.first_order_id).maybeSingle();
      if (ord && (ord.status === 'refunded' || ord.status === 'partially_refunded')) {
        await admin.from('referrals').update({ status: 'rejected' }).eq('id', ref.id);
        return;
      }
    }
    if (!ref.reward_request_id) {
      const grantKey = `referral-reward:${ref.id}`;
      const { error: gErr } = await admin.rpc('grant_credit_pool', {
        p_user_id: ref.referrer_id,
        p_pool: 'light',
        p_amount: ref.reward_credits || 30,
        p_reason: 'referral_reward',
        p_grant_key: grantKey,
      });
      if (gErr) throw new Error('REFERRAL_GRANT_FAILED');
      await admin.from('referrals').update({ status: 'rewarded', rewarded_at: new Date().toISOString(), reward_request_id: grantKey }).eq('id', ref.id);
    }
    return;
  }

  if (job.type === 'reconcile_order') {
    const orderId = typeof p.orderId === 'string' ? p.orderId : '';
    if (!orderId) return;
    const { data: order } = await admin.from('orders').select('id, status, razorpay_order_id, amount_paise, currency').eq('id', orderId).maybeSingle();
    if (!order || order.status === 'paid') return;
    if (!isRazorpayLiveConfigured() || !order.razorpay_order_id || String(order.razorpay_order_id).startsWith('order_SIM_')) return;
    const instance = getRazorpayInstance()!;
    const list = (await instance.orders.fetchPayments(order.razorpay_order_id)) as unknown as { items?: Array<{ id: string; status?: string; amount?: number; currency?: string; method?: string; created_at?: number }> };
    let anyCaptured = false;
    for (const pay of list.items ?? []) {
      if (pay.status === 'captured' && Number(pay.amount) === order.amount_paise) {
        anyCaptured = true;
        await admin.rpc('apply_payment_capture', {
          p_razorpay_payment_id: pay.id,
          p_amount_paise: Number(pay.amount),
          p_currency: pay.currency || order.currency || 'INR',
          p_method: pay.method || null,
          p_razorpay_order_id: order.razorpay_order_id,
          p_gateway_created_at: pay.created_at ? new Date(pay.created_at * 1000).toISOString() : new Date().toISOString(),
          p_is_test: false,
          p_status: 'captured',
          p_order_id: order.id,
        });
      }
    }
    if (!anyCaptured && job.attempts < job.max_attempts) {
      throw new Error('PAYMENT_STILL_PENDING_RECONCILIATION');
    }
    return;
  }

  // Unknown email job types also handled via email queue naming convention.
  if (job.type.startsWith('send_') || job.type.endsWith('_email')) {
    await handleEmailJob(job);
    return;
  }

  throw new Error(`UNSUPPORTED_JOB_TYPE_${job.type.slice(0, 20)}`);
}

export async function runDueJobs(opts: { limit?: number; workerName?: string } = {}): Promise<JobRunSummary> {
  const admin = createAdminSupabaseClient();
  const limit = Math.max(1, Math.min(100, opts.limit ?? 20));
  const { data: claimedRows, error } = await admin.rpc('claim_due_jobs', {
    p_limit: limit,
    p_worker: (opts.workerName || 'cron-worker').slice(0, 80),
  });
  if (error) throw error;

  const summary: JobRunSummary = { claimed: claimedRows?.length ?? 0, succeeded: 0, failed: 0, emailSkippedNotConfigured: 0, errorCodes: {} };
  for (const job of (claimedRows ?? []) as ClaimedJob[]) {
    try {
      if (EMAIL_JOB_TYPES.has(job.type)) {
        const outcome = await handleEmailJob(job);
        if (outcome === 'skipped_no_provider') {
          // Honest cancellation with explicit code — NEVER pretend email was sent!
          await admin.from('jobs').update({
            status: 'cancelled',
            last_error_code: 'EMAIL_PROVIDER_NOT_CONFIGURED',
            completed_at: new Date().toISOString(),
            locked_at: null,
            locked_by: null,
            updated_at: new Date().toISOString(),
          }).eq('id', job.id);
          summary.emailSkippedNotConfigured += 1;
          continue;
        }
      } else {
        await handleDurableJob(job);
      }
      await admin.rpc('complete_job', { p_job_id: job.id, p_succeeded: true, p_error_code: null });
      summary.succeeded += 1;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'JOB_FAILED';
      const code = msg.replace(/[^A-Z0-9_]/gi, '_').toUpperCase().slice(0, 50) || 'JOB_FAILED';
      summary.errorCodes[code] = (summary.errorCodes[code] ?? 0) + 1;
      try {
        await admin.rpc('complete_job', { p_job_id: job.id, p_succeeded: false, p_error_code: code });
      } catch { /* keep loop going */ }
      summary.failed += 1;
    }
  }
  return summary;
}

export interface RetentionSummary {
  expiredUploadsCleaned: number;
  expiredGuestAccountsDeleted: number;
  deletedResumesPurged: number;
  expiredExportsCleaned: number;
  aiMetadataRowsDeleted: number;
  dueAccountDeletionsExecuted: number;
  renewalRemindersQueued: number;
  expiredFixedTermPassesMarked: number;
  monthlyCreditRefreshesApplied: number;
  aiSpendPaiseToday: number;
  aiCap70AlertSent: boolean;
  nightlyReconciliation: string;
}

export async function runRetentionMaintenance(): Promise<RetentionSummary> {
  const admin = createAdminSupabaseClient();
  const storage = getStorageAdapter();
  const now = new Date();
  const nowIso = now.toISOString();
  const res: RetentionSummary = {
    expiredUploadsCleaned: 0,
    expiredGuestAccountsDeleted: 0,
    deletedResumesPurged: 0,
    expiredExportsCleaned: 0,
    aiMetadataRowsDeleted: 0,
    dueAccountDeletionsExecuted: 0,
    renewalRemindersQueued: 0,
    expiredFixedTermPassesMarked: 0,
    monthlyCreditRefreshesApplied: 0,
    aiSpendPaiseToday: 0,
    aiCap70AlertSent: false,
    nightlyReconciliation: 'not_run_yet',
  };

  // 1. Uploads: originals (and transient extracted text/drafts) deleted after 24 hours (expires_at).
  try {
    const { data: oldUploads } = await admin.from('uploads').select('id, bucket, path')
      .neq('status', 'deleted').lt('expires_at', nowIso).limit(200);
    for (const u of oldUploads ?? []) {
      try {
        await storage.remove((u.bucket || 'resume-imports') as StorageBucket, [u.path as string]);
      } catch { /* keep purging DB refs */ }
      const { error } = await admin.from('uploads').update({
        status: 'deleted', cleaned_at: nowIso, extracted_text: null, draft_content: null, updated_at: nowIso,
      }).eq('id', u.id as string);
      if (!error) res.expiredUploadsCleaned += 1;
    }
  } catch { /* report zeros on failure without failing whole job */ }

  // 2. Soft-deleted resumes purged after 7 days (DB rows + exported files in private buckets).
  try {
    const cutoff7 = new Date(now.getTime() - 7 * 86400_000).toISOString();
    const { data: delResumes } = await admin.from('resumes').select('id').not('deleted_at', 'is', null).lt('deleted_at', cutoff7).limit(100);
    for (const r of delResumes ?? []) {
      const rid = r.id as string;
      const { data: exps } = await admin.from('resume_exports').select('storage_bucket, storage_path').eq('resume_id', rid);
      for (const ex of exps ?? []) {
        try {
          await storage.remove((ex.storage_bucket || 'exports') as StorageBucket, [ex.storage_path as string]);
        } catch { /* best effort file cleanup */ }
      }
      const { error } = await admin.from('resumes').delete().eq('id', rid);
      if (!error) res.deletedResumesPurged += 1;
    }
  } catch { /* continue */ }

  // 2b. Generated export files stored in private buckets expire after 7 days (expires_at).
  try {
    const { data: oldExps } = await admin.from('resume_exports').select('id, storage_bucket, storage_path')
      .not('expires_at', 'is', null).lt('expires_at', nowIso).limit(500);
    const ids: string[] = [];
    for (const ex of oldExps ?? []) {
      if (ex.storage_path) {
        try { await storage.remove((ex.storage_bucket || 'exports') as StorageBucket, [ex.storage_path as string]); } catch { /* keep purging rows */ }
      }
      ids.push(ex.id as string);
    }
    if (ids.length > 0) {
      const { data: deletedExps } = await admin.from('resume_exports').delete().in('id', ids).select('id');
      res.expiredExportsCleaned = (deletedExps ?? ids).length;
    }
  } catch { /* continue */ }

  // 3. AI usage analytics metadata older than 180 days (credit ledger kept intact for accounting integrity).
  try {
    const cutoff180 = new Date(now.getTime() - 180 * 86400_000).toISOString();
    const { data: oldAi } = await admin.from('ai_usage').select('id').lt('created_at', cutoff180).limit(1000);
    const ids = (oldAi ?? []).map((x) => x.id as string);
    if (ids.length > 0) {
      const { error } = await admin.from('ai_usage').delete().in('id', ids);
      if (!error) res.aiMetadataRowsDeleted += ids.length;
    }
  } catch { /* continue */ }

  // Helper to permanently purge a user account while keeping minimal tax-required payment rows anonymised.
  async function purgeSingleUser(uid: string): Promise<void> {
    // Remove private storage files belonging to this user (uploads + exports + cover-letter exports).
    const { data: ups } = await admin.from('uploads').select('bucket, path').eq('user_id', uid);
    for (const u of ups ?? []) {
      try { await storage.remove((u.bucket || 'resume-imports') as StorageBucket, [u.path as string]); } catch { /* ignore */ }
    }
    const { data: exps } = await admin.from('resume_exports').select('storage_bucket, storage_path').eq('user_id', uid);
    for (const ex of exps ?? []) {
      try { await storage.remove((ex.storage_bucket || 'exports') as StorageBucket, [ex.storage_path as string]); } catch { /* ignore */ }
    }
    // Remove support tickets (no tax retention requirement on free-text messages).
    await admin.from('support_tickets').delete().eq('user_id', uid);
    // Minimal tax-ledger numbers preserved on invoices; buyer PII snapshot and stored PDF files are erased.
    const { data: invs } = await admin.from('invoices').select('id, pdf_path').eq('user_id', uid);
    for (const inv of invs ?? []) {
      const path = (inv.pdf_path as string | null) || `${uid}/${inv.id}.pdf`;
      try { await storage.remove('invoices', [path]); } catch { /* ignore */ }
    }
    await admin.from('invoices').update({ buyer_snapshot: { name: 'Account erased' }, pdf_path: null, updated_at: nowIso }).eq('user_id', uid);
    const { error: delErr } = await admin.auth.admin.deleteUser(uid);
    if (delErr) throw new Error('AUTH_USER_DELETE_FAILED');
  }

  // 4. Expired anonymous guests (30 days of inactivity -> profiles.guest_expires_at). Never touch non-anonymous users.
  try {
    const { data: expiredGuests } = await admin.from('profiles').select('user_id').not('guest_expires_at', 'is', null).lt('guest_expires_at', nowIso).eq('status', 'active').limit(100);
    for (const g of expiredGuests ?? []) {
      const uid = g.user_id as string;
      try {
        const { data: authInfo } = await admin.auth.admin.getUserById(uid);
        if (authInfo?.user && authInfo.user.is_anonymous) {
          await purgeSingleUser(uid);
          res.expiredGuestAccountsDeleted += 1;
        } else if (!authInfo?.user) {
          await admin.from('profiles').update({ guest_expires_at: null }).eq('user_id', uid);
        }
      } catch { /* keep for next run */ }
    }
  } catch { /* continue */ }

  // 5. Accounts past their 7-day deletion undo window -> permanent purge + audit log.
  try {
    const { data: dueDel } = await admin.from('profiles').select('user_id').eq('status', 'deletion_pending').not('scheduled_deletion_at', 'is', null).lte('scheduled_deletion_at', nowIso).limit(50);
    for (const d of dueDel ?? []) {
      const uid = d.user_id as string;
      try {
        await admin.from('audit_logs').insert({
          actor_id: null, actor_type: 'system', action: 'account_permanently_deleted_after_7_day_window',
          target_type: 'account', target_id: uid, metadata: { purgedAt: nowIso, minimalPaymentRecordsRetained: true },
        });
        await purgeSingleUser(uid);
        res.dueAccountDeletionsExecuted += 1;
      } catch { /* retry next run */ }
    }
  } catch { /* continue */ }

  // 6. Renewal reminders 3 days before AutoPay subscription renewal (PRD §23A).
  try {
    const in3DaysIso = new Date(now.getTime() + 3 * 86400_000).toISOString();
    const { data: soon } = await admin.from('subscriptions')
      .select('id, user_id, current_period_end').eq('status', 'active').eq('provider_mode', 'razorpay')
      .eq('cancel_at_period_end', false).gte('current_period_end', nowIso).lte('current_period_end', in3DaysIso).limit(200);
    for (const s of soon ?? []) {
      const dedupe = `renewal-remind:${s.id}:${String(s.current_period_end).slice(0, 10)}`;
      await admin.from('jobs').insert({
        type: 'renewal_reminder_email',
        payload: { userId: s.user_id },
        dedupe_key: dedupe,
        priority: 40,
      }).select('id').then(() => undefined, () => undefined);
      res.renewalRemindersQueued += 1;
    }
  } catch { /* continue */ }

  // 7. Fixed-term pass lifecycle: mark expired fixed-term rows expired, and for long fixed-term passes (>45 days, e.g. 365-day pass)
  // top up monthly credits on actual monthly anniversaries of current_period_start (never on calendar-month boundaries).
  // AutoPay subscription charges refresh credits in webhooks.ts on subscription.charged, and 30-day fixed-term passes receive
  // their single monthly allowance at order capture — so neither is topped up again by this job.
  try {
    const { data: expiredFt } = await admin.from('subscriptions')
      .update({ status: 'expired', updated_at: nowIso })
      .eq('provider_mode', 'fixed_term').in('status', ['active', 'trialing'])
      .not('current_period_end', 'is', null).lte('current_period_end', nowIso)
      .select('id');
    res.expiredFixedTermPassesMarked = (expiredFt ?? []).length;
  } catch { /* continue */ }

  try {
    const { data: fixedRows } = await admin.from('subscriptions')
      .select('id, user_id, current_period_start, current_period_end, plans(entitlements)')
      .eq('provider_mode', 'fixed_term').in('status', ['active', 'trialing'])
      .not('current_period_end', 'is', null).gt('current_period_end', nowIso).limit(500);
    for (const s of (fixedRows ?? []) as unknown as Array<{ id: string; user_id: string; current_period_start: string | null; current_period_end: string | null; plans?: { entitlements?: { lightCredits?: number; deepCredits?: number; creditReset?: string } | null } | null }>) {
      const pl = s.plans?.entitlements;
      if (!pl || pl.creditReset !== 'monthly' || !s.current_period_start || !s.current_period_end) continue;
      const startMs = Date.parse(s.current_period_start);
      const endMs = Date.parse(s.current_period_end);
      if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs - startMs <= 45 * 86400_000) continue;
      // Compute monthly anniversaries in Asia/Kolkata (UTC+05:30) so refresh timing matches billing page dates.
      const istShifted = new Date(startMs + (5.5 * 3600_000));
      const y0 = istShifted.getUTCFullYear(), m0 = istShifted.getUTCMonth(), day0 = Math.min(istShifted.getUTCDate(), 28);
      const hh = istShifted.getUTCHours(), mm = istShifted.getUTCMinutes(), ss = istShifted.getUTCSeconds();
      let monthIndex = 0;
      for (let m = 1; m <= 36; m += 1) {
        const annivMs = Date.UTC(y0, m0 + m, day0, hh, mm, ss) - (5.5 * 3600_000);
        if (annivMs <= now.getTime() && annivMs < endMs) monthIndex = m;
        else break;
      }
      if (monthIndex < 1) continue;
      const keySuffix = `fixed-anniversary:${s.id}:${monthIndex}`;
      if (typeof pl.lightCredits === 'number' && pl.lightCredits > 0) {
        const { error: le } = await admin.rpc('refresh_user_credit_pool', { p_user_id: s.user_id, p_pool: 'light', p_target: pl.lightCredits, p_period_key: keySuffix });
        if (!le) res.monthlyCreditRefreshesApplied += 1;
      }
      if (typeof pl.deepCredits === 'number' && pl.deepCredits > 0) {
        await admin.rpc('refresh_user_credit_pool', { p_user_id: s.user_id, p_pool: 'deep', p_target: pl.deepCredits, p_period_key: keySuffix });
      }
    }
  } catch { /* continue */ }

  // 8. AI monitoring: alert at 70% of daily spend cap (free AI stop at 100% is enforced live in AI gateway).
  try {
    const runtime = await getAppSettingValue<{ dailySpendCapPaise?: number; alertRatio?: number }>('ai_runtime', { dailySpendCapPaise: 5000, alertRatio: 0.7 });
    const envCapPaise = Number(process.env.AI_DAILY_SPEND_CAP_INR || '0') * 100;
    const dbCap = Number(runtime.dailySpendCapPaise ?? 5000) || 5000;
    const capPaise = envCapPaise > 0 ? Math.min(dbCap, envCapPaise) : dbCap;
    const ratio = typeof runtime.alertRatio === 'number' ? runtime.alertRatio : 0.7;
    const istStart = startOfTodayIstIso();
    const { data: spendRows } = await admin.from('ai_usage').select('cost_paise').gte('created_at', istStart).limit(5000);
    const spentPaise = (spendRows ?? []).reduce((a, r) => a + (Number(r.cost_paise) || 0), 0);
    res.aiSpendPaiseToday = spentPaise;
    if (capPaise > 0 && spentPaise >= capPaise * ratio) {
      const { data: already } = await admin.from('notifications').select('id').eq('type', 'ai_spend_cap_alert').gte('created_at', istStart).limit(1);
      if (!already || already.length === 0) {
        const { data: admins } = await admin.from('user_roles').select('user_id').eq('role', 'admin');
        const pct = Math.round((spentPaise / capPaise) * 100);
        for (const a of admins ?? []) {
          await admin.from('notifications').insert({
            user_id: a.user_id,
            type: 'ai_spend_cap_alert',
            title: `AI daily spend at ${pct}% of cap`,
            body: `Today’s estimated AI spend is ₹${(spentPaise / 100).toFixed(2)} of the ₹${(capPaise / 100).toFixed(0)} daily cap. Free-user AI stops at 100% (midnight IST reset).`,
            href: '/admin',
          });
        }
        await admin.from('audit_logs').insert({
          actor_id: null, actor_type: 'system', action: 'ai_daily_spend_70pct_alert',
          target_type: 'app_setting', target_id: 'ai_runtime', metadata: { spentPaise, capPaise, ratio },
        });
        res.aiCap70AlertSent = true;
      }
    }
  } catch { /* continue */ }

  // 9. Nightly reconciliation with Razorpay (runs once per IST calendar date; honest note when live creds absent).
  try {
    const todayKey = istDateKey();
    const settingKey = `ops_reconcile_last_${todayKey}`;
    const { data: doneFlag } = await admin.from('app_settings').select('key').eq('key', settingKey).maybeSingle();
    if (doneFlag) {
      res.nightlyReconciliation = 'already_ran_today';
    } else if (!isRazorpayLiveConfigured()) {
      await admin.from('app_settings').upsert({ key: settingKey, value: { skipped: true, reason: 'RAZORPAY keys not configured' }, is_public: false, description: 'Automated daily reconciliation marker' }, { onConflict: 'key' }).then(() => undefined, () => undefined);
      res.nightlyReconciliation = 'skipped_live_razorpay_not_configured';
    } else {
      const instance = getRazorpayInstance()!;
      const dayAgo = Math.floor((now.getTime() - 86400_000) / 1000);
      const nowEpoch = Math.floor(now.getTime() / 1000);
      const list = (await instance.payments.all({ from: dayAgo, to: nowEpoch, count: 100 } as never)) as unknown as { items?: Array<{ id: string; amount: number; status?: string; order_id?: string }> };
      let matched = 0;
      let missing = 0;
      for (const item of list.items ?? []) {
        if (item.status !== 'captured') continue;
        const { data: localPay } = await admin.from('payments').select('id, amount_paise').eq('razorpay_payment_id', item.id).maybeSingle();
        if (localPay && localPay.amount_paise === Number(item.amount)) matched += 1;
        else missing += 1;
      }
      await admin.from('app_settings').upsert({ key: settingKey, value: { matched, missing, checkedAt: nowIso }, is_public: false, description: 'Automated daily reconciliation marker' }, { onConflict: 'key' }).then(() => undefined, () => undefined);
      if (missing > 0) {
        await admin.from('audit_logs').insert({ actor_id: null, actor_type: 'system', action: 'nightly_reconciliation_mismatch_alert', target_type: 'payments', target_id: todayKey, metadata: { matched, missing } });
      }
      res.nightlyReconciliation = `compared:${matched} matched, ${missing} mismatched`;
    }
  } catch {
    res.nightlyReconciliation = 'error_during_comparison';
  }

  return res;
}
