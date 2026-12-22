import { z } from 'zod';
import { requireUser } from '@/lib/auth';
import { ApiError, getRequestId, jsonError, jsonOk, parseJsonBody } from '@/lib/api';
import { createAdminSupabaseClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

const patchSchema = z.object({
  title: z.string().trim().min(1).max(120).optional(),
  company: z.string().trim().max(180).optional(),
  roleTitle: z.string().trim().max(160).optional(),
  tone: z.enum(['formal', 'friendly', 'confident', 'concise']).optional(),
  resumeId: z.string().uuid().nullable().optional(),
  content: z.string().min(10).max(30_000).optional(),
  factIds: z.array(z.string().max(120)).max(100).optional(),
});

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const requestId = getRequestId(request);
  try {
    const { id } = await context.params;
    if (!z.string().uuid().safeParse(id).success) throw new ApiError('COVER_LETTER_NOT_FOUND', 'Cover letter not found.', 404);
    const user = await requireUser({ allowAnonymous: true });
    const { data } = await createAdminSupabaseClient().from('cover_letters').select('id, title, company, role_title, tone, resume_id, content, fact_ids, version, created_at, updated_at')
      .eq('id', id).eq('user_id', user.id).maybeSingle();
    if (!data) throw new ApiError('COVER_LETTER_NOT_FOUND', 'Cover letter not found in your account.', 404);
    return jsonOk({ coverLetter: data });
  } catch (err) {
    return jsonError(err, requestId);
  }
}

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const requestId = getRequestId(request);
  try {
    const { id } = await context.params;
    if (!z.string().uuid().safeParse(id).success) throw new ApiError('COVER_LETTER_NOT_FOUND', 'Cover letter not found.', 404);
    const user = await requireUser({ allowAnonymous: true });
    const body = await parseJsonBody(request, patchSchema, 100_000);
    const admin = createAdminSupabaseClient();
    const { data: existing } = await admin.from('cover_letters').select('id, version').eq('id', id).eq('user_id', user.id).maybeSingle();
    if (!existing) throw new ApiError('COVER_LETTER_NOT_FOUND', 'Cover letter not found in your account.', 404);

    const updates: Record<string, unknown> = { updated_at: new Date().toISOString(), version: (existing.version || 1) + 1 };
    if (body.title !== undefined) updates.title = body.title;
    if (body.company !== undefined) updates.company = body.company;
    if (body.roleTitle !== undefined) updates.role_title = body.roleTitle;
    if (body.tone !== undefined) updates.tone = body.tone;
    if (body.content !== undefined) updates.content = body.content;
    if (body.factIds !== undefined) updates.fact_ids = body.factIds;
    if (body.resumeId !== undefined) {
      if (body.resumeId) {
        const { data: own } = await admin.from('resumes').select('id').eq('id', body.resumeId).eq('user_id', user.id).is('deleted_at', null).maybeSingle();
        if (!own) throw new ApiError('RESUME_NOT_FOUND', 'Linked resume not found.', 404);
      }
      updates.resume_id = body.resumeId;
    }

    const { data, error } = await admin.from('cover_letters').update(updates).eq('id', id).eq('user_id', user.id)
      .select('id, title, company, role_title, tone, resume_id, content, fact_ids, version, created_at, updated_at').single();
    if (error) throw error;
    return jsonOk({ coverLetter: data });
  } catch (err) {
    return jsonError(err, requestId);
  }
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  const requestId = getRequestId(request);
  try {
    const { id } = await context.params;
    if (!z.string().uuid().safeParse(id).success) throw new ApiError('COVER_LETTER_NOT_FOUND', 'Cover letter not found.', 404);
    const user = await requireUser({ allowAnonymous: true });
    const admin = createAdminSupabaseClient();
    const { data, error } = await admin.from('cover_letters').delete().eq('id', id).eq('user_id', user.id).select('id');
    if (error) throw error;
    if (!data || data.length === 0) throw new ApiError('COVER_LETTER_NOT_FOUND', 'Cover letter not found in your account.', 404);
    return jsonOk({ ok: true });
  } catch (err) {
    return jsonError(err, requestId);
  }
}
