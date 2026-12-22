import { z } from 'zod';
import { requireUser } from '@/lib/auth';
import { ApiError, getRequestId, jsonError, jsonOk } from '@/lib/api';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { mapResumeDbRows, loadActivePlanSummaries } from '@/lib/server-resumes';

export const dynamic = 'force-dynamic';

export async function POST(_request: Request, context: { params: Promise<{ id: string }> }) {
  const requestId = getRequestId(_request);
  try {
    const { id } = await context.params;
    if (!z.string().uuid().safeParse(id).success) throw new ApiError('RESUME_NOT_FOUND', 'Resume not found.', 404);
    const user = await requireUser({ allowAnonymous: true });
    const sb = await createServerSupabaseClient();
    const { data, error } = await sb
      .from('resumes')
      .update({ deleted_at: null, updated_at: new Date().toISOString() })
      .eq('id', id)
      .eq('user_id', user.id)
      .not('deleted_at', 'is', null)
      .select('*, resume_templates(slug, name, tier, class)');
    if (error) {
      if (String(error.message || '').includes('RESUME_LIMIT_REACHED')) {
        const plans = await loadActivePlanSummaries();
        throw new ApiError('RESUME_LIMIT_REACHED', 'Restoring would go over your active resume limit. Upgrade on Pricing or keep one of your active resumes.', 402, { plans });
      }
      throw error;
    }
    if (!data || data.length === 0) throw new ApiError('RESUME_NOT_FOUND', 'No deleted resume found with that ID (it may already be restored or permanently purged).', 404);
    const mapped = await mapResumeDbRows(data as never);
    return jsonOk({ ok: true, resume: mapped[0] });
  } catch (err) {
    return jsonError(err, requestId);
  }
}
