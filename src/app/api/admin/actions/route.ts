import { z } from 'zod';
import { requireAdmin } from '@/lib/auth';
import { ApiError, getRequestId, jsonError, jsonOk, parseJsonBody } from '@/lib/api';
import { createAdminSupabaseClient } from '@/lib/supabase/server';
import { writeMandatoryAuditLog } from '@/lib/admin-audit';
import { createGatewayRefund } from '@/lib/billing/checkout';
import { executeAutoRefundForPayment } from '@/lib/billing/refund-runner';
import { runDueJobs, runRetentionMaintenance } from '@/lib/jobs/runner';
import { CANNED_REPLIES_DEFAULT } from '@/lib/legal';
import { searchAdminUsers } from '@/lib/server-admin-users';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const base = { reason: z.string().trim().min(3, 'Provide a clear reason (min 3 characters).').max(500) };

const actionSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('credits.grant'), userId: z.string().uuid(), pool: z.enum(['light', 'deep']), amount: z.number().int().refine((n) => n !== 0 && Math.abs(n) <= 10000), ...base }),
  z.object({ action: z.literal('user.status'), userId: z.string().uuid(), status: z.enum(['active', 'suspended']), ...base }),
  z.object({ action: z.literal('refund.approve'), refundId: z.string().uuid(), ...base }),
  z.object({ action: z.literal('refund.reject'), refundId: z.string().uuid(), ...base }),
  z.object({ action: z.literal('refund.manual'), paymentId: z.string().uuid(), amountPaise: z.number().int().min(100), ...base }),
  z.object({ action: z.literal('templates.update'), id: z.string().uuid(), active: z.boolean().optional(), tier: z.enum(['free', 'pro']).optional(), ...base }),
  z.object({ action: z.literal('coupons.create'), code: z.string().regex(/^[A-Z0-9_-]{3,32}$/), type: z.enum(['percent', 'flat']), value: z.number().int().min(1).max(10000000), minAmountPaise: z.number().int().min(0).default(0), maxDiscountPaise: z.number().int().min(1).nullable().optional(), maxRedemptions: z.number().int().min(1).nullable().optional(), perUserLimit: z.number().int().min(1).max(100).default(1), appliesToCodes: z.array(z.string()).max(10).optional(), expiresAt: z.string().datetime().nullable().optional(), ...base }),
  z.object({ action: z.literal('coupons.toggle'), id: z.string().uuid(), active: z.boolean(), ...base }),
  z.object({ action: z.literal('flags.update'), key: z.string().min(2).max(80), enabled: z.boolean(), rolloutPercent: z.number().int().min(0).max(100).optional(), ...base }),
  z.object({ action: z.literal('ai.cap'), dailySpendCapPaise: z.number().int().min(1000).max(100_000_00), ...base }),
  z.object({ action: z.literal('support.reply'), ticketId: z.string().uuid(), reply: z.string().trim().min(5).max(4000), status: z.enum(['open', 'in_progress', 'waiting_on_user', 'resolved', 'closed']), ...base }),
  z.object({ action: z.literal('jobs.run'), mode: z.enum(['due_jobs', 'retention', 'all']).default('all'), ...base }),
  z.object({ action: z.literal('jobs.retry'), jobId: z.string().uuid(), ...base }),
  z.object({ action: z.literal('invoices.regenerate'), invoiceId: z.string().uuid(), ...base }),
]);

export async function POST(request: Request) {
  const requestId = getRequestId(request);
  try {
    const adminUser = await requireAdmin({ write: true });
    const body = await parseJsonBody(request, actionSchema, 60_000);
    const admin = createAdminSupabaseClient();

    switch (body.action) {
      case 'credits.grant': {
        const { data: prof } = await admin.from('profiles').select('user_id').eq('user_id', body.userId).maybeSingle();
        if (!prof) throw new ApiError('USER_NOT_FOUND', 'That user does not exist.', 404);
        const grantKey = `admin:${adminUser.id}:${crypto.randomUUID()}`;
        const { data: balance, error } = await admin.rpc('grant_credit_pool', {
          p_user_id: body.userId, p_pool: body.pool, p_amount: body.amount,
          p_reason: `admin: ${body.reason}`, p_grant_key: grantKey,
        });
        if (error) throw error;
        await writeMandatoryAuditLog({ actorId: adminUser.id, action: 'admin_grant_credits', targetType: 'user', targetId: body.userId, reason: body.reason, metadata: { pool: body.pool, amount: body.amount }, requestId });
        return jsonOk({ ok: true, balance, message: `${body.pool === 'light' ? 'Light' : 'Deep'} credit pool updated by ${body.amount > 0 ? '+' : ''}${body.amount}. New balance: ${balance}.` });
      }
      case 'user.status': {
        if (body.userId === adminUser.id && body.status === 'suspended') throw new ApiError('SELF_SUSPEND_FORBIDDEN', 'You cannot suspend your own admin account.', 400);
        const { data: upRows, error } = await admin.from('profiles').update({ status: body.status, updated_at: new Date().toISOString() }).eq('user_id', body.userId).select('user_id');
        if (error) throw error;
        if (!upRows || upRows.length !== 1) throw new ApiError('USER_NOT_FOUND', 'That user does not exist.', 404);
        await writeMandatoryAuditLog({ actorId: adminUser.id, action: 'admin_set_user_status', targetType: 'user', targetId: body.userId, reason: body.reason, metadata: { status: body.status }, requestId });
        return jsonOk({ ok: true, message: `User marked ${body.status}.` });
      }
      case 'refund.approve': {
        const { data: refund } = await admin.from('refunds').select('*').eq('id', body.refundId).maybeSingle();
        if (!refund) throw new ApiError('REFUND_NOT_FOUND', 'Refund record not found.', 404);
        if (!['requested', 'approved', 'failed'].includes(refund.status)) throw new ApiError('REFUND_ALREADY_DECIDED', `This refund is already ${refund.status}.`, 409);
        if (!refund.payment_id) throw new ApiError('PAYMENT_NOT_FOUND', 'This refund has no linked payment.', 404);
        const res = await executeAutoRefundForPayment(refund.payment_id as string, body.reason || (refund.reason as string) || 'manual_review', { refundId: refund.id });
        if (!res.ok) throw new ApiError('REFUND_FAILED', `Gateway refund could not be completed (${res.reason || 'unknown error'}). Please check payment status.`, 502);
        const patch: Record<string, unknown> = { actor_id: adminUser.id, decided_at: new Date().toISOString(), updated_at: new Date().toISOString() };
        if (res.reason === 'ALREADY_FULLY_REFUNDED') patch.status = 'processed';
        const { data: rUpdated, error: ruErr } = await admin.from('refunds').update(patch).eq('id', body.refundId).select('id');
        if (ruErr) throw ruErr;
        if (!rUpdated || rUpdated.length !== 1) throw new ApiError('REFUND_NOT_FOUND', 'Refund record could not be updated.', 404);
        await writeMandatoryAuditLog({ actorId: adminUser.id, action: 'admin_approve_refund', targetType: 'refund', targetId: body.refundId, reason: body.reason, metadata: { amountPaise: refund.amount_paise, isTest: res.isTest }, requestId });
        return jsonOk({ ok: true, isTest: res.isTest, message: res.isTest ? 'Refund processed via LOCAL SIMULATOR (is_test=true; no real money moved).' : 'Refund issued through Razorpay.' });
      }
      case 'refund.reject': {
        const { data: curRefund } = await admin.from('refunds').select('id, status, user_id').eq('id', body.refundId).maybeSingle();
        if (!curRefund) throw new ApiError('REFUND_NOT_FOUND', 'Refund record not found.', 404);
        if (!['requested', 'approved'].includes(String(curRefund.status))) throw new ApiError('REFUND_ALREADY_DECIDED', `This refund is already ${curRefund.status}.`, 409);
        const { data: rjRows, error } = await admin.from('refunds').update({
          status: 'rejected', actor_id: adminUser.id, decided_at: new Date().toISOString(), failure_reason_code: 'REJECTED_BY_ADMIN', updated_at: new Date().toISOString(),
        }).eq('id', body.refundId).in('status', ['requested', 'approved']).select('id');
        if (error) throw error;
        if (!rjRows || rjRows.length !== 1) throw new ApiError('REFUND_ALREADY_DECIDED', 'This refund was decided concurrently and was not modified.', 409);
        if (curRefund.user_id) {
          await admin.from('notifications').insert({ user_id: curRefund.user_id, type: 'refund_rejected', title: 'Update on your refund request', body: `After review, we could not approve this refund request. Reason: ${body.reason}`, href: '/app/billing' });
        }
        await writeMandatoryAuditLog({ actorId: adminUser.id, action: 'admin_reject_refund', targetType: 'refund', targetId: body.refundId, reason: body.reason, requestId });
        return jsonOk({ ok: true, message: 'Refund request rejected with recorded reason.' });
      }
      case 'refund.manual': {
        const { data: payment } = await admin.from('payments').select('id, amount_paise, refunded_amount_paise, is_test, razorpay_payment_id, status').eq('id', body.paymentId).maybeSingle();
        if (!payment) throw new ApiError('PAYMENT_NOT_FOUND', 'Payment not found.', 404);
        if (payment.status !== 'captured' && payment.status !== 'partially_refunded') throw new ApiError('PAYMENT_NOT_CAPTURED', 'Only captured payments can be refunded.', 422);
        const remaining = payment.amount_paise - (payment.refunded_amount_paise || 0);
        if (body.amountPaise > remaining) throw new ApiError('REFUND_AMOUNT_TOO_HIGH', `Maximum refundable remaining is ₹${(remaining / 100).toFixed(2)}.`, 422);
        const gateway = await createGatewayRefund({
          paymentDbId: payment.id, razorpayPaymentId: payment.razorpay_payment_id,
          amountPaise: body.amountPaise, reason: `admin: ${body.reason}`.slice(0, 180), isTestPayment: Boolean(payment.is_test),
        });
        const { error: mrErr } = await admin.rpc('apply_refund_result', {
          p_razorpay_refund_id: gateway.razorpayRefundId, p_razorpay_payment_id: payment.razorpay_payment_id,
          p_amount_paise: body.amountPaise, p_status: gateway.status, p_refund_id: null, p_event_time: new Date().toISOString(),
        });
        if (mrErr) throw mrErr;
        await writeMandatoryAuditLog({ actorId: adminUser.id, action: 'admin_manual_refund', targetType: 'payment', targetId: body.paymentId, reason: body.reason, metadata: { amountPaise: body.amountPaise, isTest: gateway.isTest }, requestId });
        return jsonOk({ ok: true, isTest: gateway.isTest, message: gateway.isTest ? 'Manual refund processed in local simulator.' : 'Manual refund issued through Razorpay.' });
      }
      case 'templates.update': {
        if (body.active === undefined && body.tier === undefined) throw new ApiError('NO_CHANGES', 'Specify active or tier to change.', 400);
        const updates: Record<string, unknown> = { updated_at: new Date().toISOString() };
        if (body.active !== undefined) updates.active = body.active;
        if (body.tier !== undefined) updates.tier = body.tier;
        const { data: tUp, error } = await admin.from('resume_templates').update(updates).eq('id', body.id).select('id');
        if (error) throw error;
        if (!tUp || tUp.length !== 1) throw new ApiError('TEMPLATE_NOT_FOUND', 'Template not found.', 404);
        await writeMandatoryAuditLog({ actorId: adminUser.id, action: 'admin_update_template', targetType: 'template', targetId: body.id, reason: body.reason, metadata: { active: body.active, tier: body.tier }, requestId });
        return jsonOk({ ok: true, message: 'Template settings updated. Changes apply to new exports (existing unlocked resumes keep their plan grants).' });
      }
      case 'coupons.create': {
        if (body.type === 'percent' && body.value > 100) throw new ApiError('INVALID_PERCENT', 'Percent coupons cannot exceed 100%.', 422);
        const { data: c, error } = await admin.from('coupons').insert({
          code: String(body.code || '').toUpperCase().trim(), type: body.type, value: Number(body.value),
          min_amount_paise: body.minAmountPaise,
          max_discount_paise: body.type === 'percent' ? (body.maxDiscountPaise ?? null) : null,
          max_redemptions: body.maxRedemptions ?? null,
          per_user_limit: body.perUserLimit,
          applies_to_codes: body.appliesToCodes && body.appliesToCodes.length > 0 ? body.appliesToCodes : null,
          expires_at: body.expiresAt ?? null,
          active: true,
        }).select('id, code').single();
        if (error) throw error;
        await writeMandatoryAuditLog({ actorId: adminUser.id, action: 'admin_create_coupon', targetType: 'coupon', targetId: c!.id as string, reason: body.reason, metadata: { code: body.code, type: body.type, value: body.value }, requestId });
        return jsonOk({ ok: true, message: `Coupon ${body.code} created.` });
      }
      case 'coupons.toggle': {
        const { data: cUp, error: cErr } = await admin.from('coupons').update({ active: body.active, updated_at: new Date().toISOString() }).eq('id', body.id).select('id');
        if (cErr) throw cErr;
        if (!cUp || cUp.length !== 1) throw new ApiError('COUPON_NOT_FOUND', 'Coupon not found.', 404);
        await writeMandatoryAuditLog({ actorId: adminUser.id, action: 'admin_toggle_coupon', targetType: 'coupon', targetId: body.id, reason: body.reason, metadata: { active: body.active }, requestId });
        return jsonOk({ ok: true, message: body.active ? 'Coupon activated.' : 'Coupon deactivated.' });
      }
      case 'flags.update': {
        const updates: Record<string, unknown> = { enabled: body.enabled, updated_at: new Date().toISOString() };
        if (body.rolloutPercent !== undefined) updates.rollout_percent = body.rolloutPercent;
        const { data: fUp, error } = await admin.from('feature_flags').update(updates).eq('key', body.key).select('key');
        if (error) throw error;
        if (!fUp || fUp.length !== 1) throw new ApiError('FLAG_NOT_FOUND', 'Feature flag not found.', 404);
        await writeMandatoryAuditLog({ actorId: adminUser.id, action: 'admin_update_feature_flag', targetType: 'feature_flag', targetId: body.key, reason: body.reason, metadata: { enabled: body.enabled, rolloutPercent: body.rolloutPercent }, requestId });
        return jsonOk({ ok: true, message: `Flag ${body.key} ${body.enabled ? 'enabled' : 'disabled'}.` });
      }
      case 'ai.cap': {
        const { data: cur } = await admin.from('app_settings').select('value').eq('key', 'ai_runtime').maybeSingle();
        const merged = { ...((cur?.value as Record<string, unknown>) ?? {}), dailySpendCapPaise: body.dailySpendCapPaise };
        const { error } = await admin.from('app_settings').upsert({ key: 'ai_runtime', value: merged, is_public: false }, { onConflict: 'key' });
        if (error) throw error;
        await writeMandatoryAuditLog({ actorId: adminUser.id, action: 'admin_update_ai_daily_cap', targetType: 'app_setting', targetId: 'ai_runtime', reason: body.reason, metadata: { dailySpendCapPaise: body.dailySpendCapPaise }, requestId });
        return jsonOk({ ok: true, message: `Daily AI spend cap updated to ₹${(body.dailySpendCapPaise / 100).toFixed(2)}.` });
      }
      case 'support.reply': {
        const { data: ticket } = await admin.from('support_tickets').select('id, user_id, contact_email, subject').eq('id', body.ticketId).maybeSingle();
        if (!ticket) throw new ApiError('TICKET_NOT_FOUND', 'Ticket not found.', 404);
        const { error } = await admin.from('support_tickets').update({
          admin_reply: body.reply, replied_at: new Date().toISOString(), status: body.status,
          resolved_at: body.status === 'resolved' ? new Date().toISOString() : null,
          assigned_to: adminUser.id, updated_at: new Date().toISOString(),
        }).eq('id', body.ticketId);
        if (error) throw error;
        if (ticket.user_id) {
          await admin.from('notifications').insert({ user_id: ticket.user_id, type: 'support_reply', title: `Support reply: ${ticket.subject}`, body: body.reply.slice(0, 500), href: '/app/settings' });
        }
        await writeMandatoryAuditLog({ actorId: adminUser.id, action: 'admin_reply_support_ticket', targetType: 'support_ticket', targetId: body.ticketId, reason: body.reason, requestId });
        const { isEmailConfigured, sendTransactionalEmail } = await import('@/lib/email/resend');
        let emailSent = false;
        if (isEmailConfigured() && ticket.contact_email) {
          try {
            await sendTransactionalEmail({ to: ticket.contact_email as string, subject: `Re: ${ticket.subject} [QG-${String(ticket.id).slice(0, 8).toUpperCase()}]`, text: body.reply });
            emailSent = true;
          } catch { emailSent = false; }
        }
        return jsonOk({ ok: true, emailSent, message: `Reply saved and user notified in app. ${emailSent ? 'Email also sent.' : 'Email not sent because RESEND_API_KEY is not configured on this server.'}` });
      }
      case 'jobs.run': {
        const out: Record<string, unknown> = {};
        if (body.mode === 'due_jobs' || body.mode === 'all') out.jobs = await runDueJobs({ limit: 20, workerName: `admin:${adminUser.id.slice(0, 8)}` });
        if (body.mode === 'retention' || body.mode === 'all') out.retention = await runRetentionMaintenance();
        await writeMandatoryAuditLog({ actorId: adminUser.id, action: 'admin_run_jobs_now', targetType: 'jobs', targetId: body.mode, reason: body.reason, metadata: out, requestId });
        return jsonOk({ ok: true, ...out, message: 'Maintenance/job run completed with live results below.' });
      }
      case 'jobs.retry': {
        const { data: jUp, error } = await admin.from('jobs').update({ status: 'queued', run_at: new Date().toISOString(), attempts: 0, completed_at: null, locked_at: null, locked_by: null, last_error_code: null, updated_at: new Date().toISOString() }).eq('id', body.jobId).select('id');
        if (error) throw error;
        if (!jUp || jUp.length !== 1) throw new ApiError('JOB_NOT_FOUND', 'Job not found.', 404);
        await writeMandatoryAuditLog({ actorId: adminUser.id, action: 'admin_retry_job', targetType: 'job', targetId: body.jobId, reason: body.reason, requestId });
        return jsonOk({ ok: true, message: 'Job re-queued for the next worker run.' });
      }
      case 'invoices.regenerate': {
        const { data: inv } = await admin.from('invoices').select('id, payment_id, is_test, user_id').eq('id', body.invoiceId).maybeSingle();
        if (!inv) throw new ApiError('INVOICE_NOT_FOUND', 'Invoice not found.', 404);
        await writeMandatoryAuditLog({ actorId: adminUser.id, action: 'admin_regenerate_invoice_pdf', targetType: 'invoice', targetId: body.invoiceId, reason: body.reason, requestId });
        return jsonOk({ ok: true, invoiceId: body.invoiceId, downloadUrl: `/api/invoices/${body.invoiceId}?download=1`, message: 'Invoice PDF is rendered fresh from database invoice rows on download (immutable snapshot).' });
      }
    }
  } catch (err) {
    return jsonError(err, requestId);
  }
}

export async function GET(request: Request) {
  const requestId = getRequestId(request);
  try {
    await requireAdmin();
    const url = new URL(request.url);
    const q = (url.searchParams.get('q') || '').trim().slice(0, 200);
    const users = await searchAdminUsers(q);
    return jsonOk({ users, cannedReplies: CANNED_REPLIES_DEFAULT });
  } catch (err) {
    return jsonError(err, requestId);
  }
}
