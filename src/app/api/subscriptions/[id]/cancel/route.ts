import { z } from 'zod';
import { requireUser, writeAuditLog } from '@/lib/auth';
import { ApiError, getRequestId, jsonError, jsonOk, parseJsonBody } from '@/lib/api';
import { createAdminSupabaseClient, createServerSupabaseClient } from '@/lib/supabase/server';
import { getRazorpayInstance } from '@/lib/billing/checkout';

export const dynamic = 'force-dynamic';

const schema = z.object({
  reason: z.string().trim().max(300).optional().nullable(),
});

/**
 * Cancels a subscription/pass so it does NOT renew. Access continues until current_period_end
 * (entitlements rows already carry expires_at = period end). Supports ≤2-click UI.
 */
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const requestId = getRequestId(request);
  try {
    const { id } = await context.params;
    if (!z.string().uuid().safeParse(id).success) throw new ApiError('SUBSCRIPTION_NOT_FOUND', 'Subscription not found.', 404);
    const user = await requireUser({ allowAnonymous: false });
    const body = await parseJsonBody(request, schema).catch(() => ({ reason: null }));

    const sb = await createServerSupabaseClient();
    const { data: sub } = await sb
      .from('subscriptions')
      .select('id, user_id, status, provider_mode, razorpay_subscription_id, current_period_end, cancel_at_period_end')
      .eq('id', id)
      .eq('user_id', user.id)
      .maybeSingle();
    if (!sub) throw new ApiError('SUBSCRIPTION_NOT_FOUND', 'We could not find that subscription in your account.', 404);

    const now = new Date().toISOString();
    const periodEnd = sub.current_period_end || new Date(Date.now() + 30 * 86400_000).toISOString();

    // Already non-renewing fixed-term pass: record intent clearly (it never auto-debits anyway).
    const admin = createAdminSupabaseClient();

    if (sub.provider_mode === 'razorpay' && sub.razorpay_subscription_id) {
      const instance = getRazorpayInstance();
      if (!instance) {
        throw new ApiError('PAYMENT_PROVIDER_NOT_CONFIGURED', 'Razorpay credentials are not configured on this server to cancel a live gateway mandate.', 503);
      }
      await instance.subscriptions.cancel(sub.razorpay_subscription_id, 1);
    }

    const { error: upErr } = await admin.from('subscriptions').update({
      cancel_at_period_end: true,
      cancelled_at: now,
      metadata: {
        cancelReason: body.reason || null,
        cancelRequestedBy: user.id,
        accessContinuesUntil: periodEnd,
        nonRenewing: true,
      },
      updated_at: now,
    }).eq('id', sub.id).eq('user_id', user.id);
    if (upErr) throw upErr;

    await admin.from('notifications').insert({
      user_id: user.id,
      type: 'subscription_cancelled',
      title: sub.provider_mode === 'fixed_term' ? 'Pass set not to renew' : 'Subscription cancelled — no further charges',
      body: sub.provider_mode === 'fixed_term'
        ? 'Your fixed-term pass never auto-renewed. Your plan benefits continue until the end of your current period.'
        : `We will not charge you again. Your paid access stays active until ${periodEnd}.`,
      href: '/app/billing',
    });

    await admin.from('jobs').insert({
      type: 'send_subscription_cancelled_email',
      payload: { userId: user.id, subscriptionId: sub.id, periodEnd },
      dedupe_key: `sub-cancel-email:${sub.id}:${now.slice(0, 10)}`,
      priority: 30,
    }).select('id').maybeSingle().then(() => undefined, () => undefined);

    await writeAuditLog({
      actorId: user.id,
      actorType: 'user',
      action: 'subscription_cancelled_by_owner',
      targetType: 'subscription',
      targetId: sub.id,
      metadata: { providerMode: sub.provider_mode, reason: body.reason ?? null, periodEnd },
      requestId,
    });

    return jsonOk({
      ok: true,
      status: 'cancelled_keeps_access_until_period_end',
      periodEnd,
      message: sub.provider_mode === 'fixed_term'
        ? 'Confirmed — this non-renewing pass will not charge you again. Benefits stay until your period end.'
        : `Cancelled. No further charges will be taken. Your benefits stay active until ${new Date(periodEnd).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}.`,
      emailQueued: true,
    });
  } catch (err) {
    return jsonError(err, requestId);
  }
}
