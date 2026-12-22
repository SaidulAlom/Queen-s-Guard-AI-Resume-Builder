import { z } from 'zod';
import { requireUser, writeAuditLog } from '@/lib/auth';
import { ApiError, getRequestId, jsonError, jsonOk, parseJsonBody } from '@/lib/api';
import { requireRecentReauth } from '@/lib/reauth';
import { createAdminSupabaseClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

const deleteSchema = z.object({
  password: z.string().max(200).optional().nullable(),
  confirmation: z.literal('DELETE'),
});

const postSchema = z.object({
  action: z.literal('cancel_deletion'),
});

export async function DELETE(request: Request) {
  const requestId = getRequestId(request);
  try {
    const user = await requireUser({ allowAnonymous: false });
    const body = await parseJsonBody(request, deleteSchema);
    await requireRecentReauth(user, { password: body.password ?? null });
    void body.confirmation;

    const now = new Date();
    const scheduled = new Date(now.getTime() + 7 * 86400_000);
    const admin = createAdminSupabaseClient();
    const { error } = await admin.from('profiles').update({
      status: 'deletion_pending',
      deletion_requested_at: now.toISOString(),
      scheduled_deletion_at: scheduled.toISOString(),
      marketing_opt_in: false,
      updated_at: now.toISOString(),
    }).eq('user_id', user.id);
    if (error) throw error;

    await admin.from('notifications').insert({
      user_id: user.id,
      type: 'account_deletion_scheduled',
      title: 'Account deletion scheduled (7-day undo window)',
      body: `Your account and resumes are scheduled for permanent deletion on ${scheduled.toISOString()}. You can undo this anytime before then from Settings.`,
      href: '/app/settings',
    });

    await admin.from('jobs').insert({
      type: 'send_account_deletion_email',
      payload: { userId: user.id, scheduledFor: scheduled.toISOString() },
      dedupe_key: `delete-email:${user.id}:${now.toISOString().slice(0, 10)}`,
      priority: 30,
    }).select('id').maybeSingle().then(() => undefined, () => undefined);

    await writeAuditLog({ actorId: user.id, actorType: 'user', action: 'account_deletion_scheduled', targetType: 'profile', targetId: user.id, metadata: { scheduledDeletionAt: scheduled.toISOString() }, requestId });

    return jsonOk({
      ok: true,
      status: 'deletion_pending',
      scheduledDeletionAt: scheduled.toISOString(),
      message: 'Deletion is scheduled in 7 days. Until then nothing is permanently erased — you can cancel deletion in one click from Settings.',
      emailDeliveryNote: 'A confirmation notification is saved in your account; email delivery to your inbox requires RESEND_API_KEY to be configured.',
    });
  } catch (err) {
    return jsonError(err, requestId);
  }
}

export async function POST(request: Request) {
  const requestId = getRequestId(request);
  try {
    const user = await requireUser({ allowAnonymous: true });
    const body = await parseJsonBody(request, postSchema);
    void body.action;
    const admin = createAdminSupabaseClient();
    const { data: p } = await admin.from('profiles').select('status, scheduled_deletion_at').eq('user_id', user.id).maybeSingle();
    if (!p || p.status !== 'deletion_pending') throw new ApiError('NO_PENDING_DELETION', 'Your account does not have a pending deletion.', 400);
    if (p.scheduled_deletion_at && Date.parse(p.scheduled_deletion_at) <= Date.now()) {
      throw new ApiError('UNDO_WINDOW_PASSED', 'The 7-day undo window has already ended and deletion is being processed.', 410);
    }
    const { error: upError } = await admin.from('profiles').update({
      status: 'active',
      deletion_requested_at: null,
      scheduled_deletion_at: null,
      updated_at: new Date().toISOString(),
    }).eq('user_id', user.id);
    if (upError) throw upError;
    await writeAuditLog({ actorId: user.id, actorType: 'user', action: 'account_deletion_cancelled', targetType: 'profile', targetId: user.id, requestId });
    return jsonOk({ ok: true, status: 'active', message: 'Welcome back — your account and resumes are restored and no longer scheduled for deletion.' });
  } catch (err) {
    return jsonError(err, requestId);
  }
}
