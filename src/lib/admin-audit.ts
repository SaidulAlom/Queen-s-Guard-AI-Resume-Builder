import 'server-only';
import { createAdminSupabaseClient } from '@/lib/supabase/server';
import { ApiError } from '@/lib/api';

/** Synchronous audit write that THROWS on failure — required for high-risk admin writes (PRD §23). */
export async function writeMandatoryAuditLog(input: {
  actorId: string;
  action: string;
  targetType?: string;
  targetId?: string;
  reason: string;
  metadata?: Record<string, unknown>;
  requestId?: string;
}): Promise<void> {
  const admin = createAdminSupabaseClient();
  const { error } = await admin.from('audit_logs').insert({
    actor_id: input.actorId,
    actor_type: 'admin',
    action: input.action,
    target_type: input.targetType ?? null,
    target_id: input.targetId ?? null,
    metadata: { reason: input.reason, ...(input.metadata ?? {}) },
    request_id: input.requestId ?? null,
  });
  if (error) {
    throw new ApiError('AUDIT_LOG_FAILED', 'Could not record the required audit log entry, so the action was not confirmed.', 500);
  }
}
