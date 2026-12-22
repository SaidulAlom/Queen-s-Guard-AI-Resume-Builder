import { z } from 'zod';
import { requireUser } from '@/lib/auth';
import { ApiError, getRequestId, jsonError, jsonOk, parseJsonBody } from '@/lib/api';
import { createAdminSupabaseClient, createServerSupabaseClient } from '@/lib/supabase/server';
import { resumeContentSchema, resumeDesignSchema } from '@/features/resume/schema';
import { mapResumeDbRows, loadActivePlanSummaries } from '@/lib/server-resumes';

export const dynamic = 'force-dynamic';

const patchSchema = z.object({
  title: z.string().trim().min(1).max(120).optional(),
  templateSlug: z.string().trim().min(1).max(80).optional(),
  content: resumeContentSchema.optional(),
  design: resumeDesignSchema.optional(),
  paper: z.enum(['A4', 'Letter']).optional(),
  version: z.number().int().min(1),
});

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const requestId = getRequestId(request);
  try {
    const { id } = await context.params;
    if (!z.string().uuid().safeParse(id).success) throw new ApiError('RESUME_NOT_FOUND', 'Resume not found.', 404);
    const user = await requireUser({ allowAnonymous: true });
    const sb = await createServerSupabaseClient();
    const { data, error } = await sb.from('resumes').select('*, resume_templates(slug, name, tier, class)').eq('id', id).eq('user_id', user.id).is('deleted_at', null).maybeSingle();
    if (error) throw error;
    if (!data) throw new ApiError('RESUME_NOT_FOUND', 'We could not find that resume in your account.', 404);
    const mapped = (await mapResumeDbRows([data as never]))[0]!;
    return jsonOk({ resume: mapped });
  } catch (err) {
    return jsonError(err, requestId);
  }
}

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const requestId = getRequestId(request);
  try {
    const { id } = await context.params;
    if (!z.string().uuid().safeParse(id).success) throw new ApiError('RESUME_NOT_FOUND', 'Resume not found.', 404);
    const user = await requireUser({ allowAnonymous: true });
    const body = await parseJsonBody(request, patchSchema, 2_500_000);
    const sb = await createServerSupabaseClient();

    const { data: existing, error: exErr } = await sb.from('resumes').select('id, title, version').eq('id', id).eq('user_id', user.id).is('deleted_at', null).maybeSingle();
    if (exErr) throw exErr;
    if (!existing) throw new ApiError('RESUME_NOT_FOUND', 'We could not find that resume in your account.', 404);

    let templateChanged = false;
    const directUpdate: Record<string, unknown> = {};
    if (body.title !== undefined) directUpdate.title = body.title;
    if (body.paper !== undefined) directUpdate.paper = body.paper;
    if (body.templateSlug) {
      const { data: tpl } = await createAdminSupabaseClient().from('resume_templates').select('id').eq('slug', body.templateSlug).eq('active', true).maybeSingle();
      if (!tpl) throw new ApiError('TEMPLATE_UNAVAILABLE', 'That template is not active right now.', 422);
      directUpdate.template_id = tpl.id;
      templateChanged = true;
    }

    // save_resume RPC handles optimistic concurrency and snapshot creation (last 20 kept by trigger).
    // Note: save_resume takes p_expected_version and updates content/design/title. For template/paper-only changes we still bump via save_resume so versions stay consistent.
    const { data: saved, error: saveErr } = await sb.rpc('save_resume', {
      p_resume_id: id,
      p_title: body.title ?? existing.title,
      p_content: body.content ?? null,
      p_design: body.design ? { ...body.design, ...(body.templateSlug ? { templateSlug: body.templateSlug } : {}) } : null,
      p_paper: body.paper ?? null,
      p_expected_version: body.version,
    });

    if (saveErr) {
      const msg = String(saveErr.message ?? '');
      if (saveErr.code === '40001' || msg.includes('VERSION_CONFLICT')) {
        const { data: fresh } = await sb.from('resumes').select('*, resume_templates(slug, name, tier, class)').eq('id', id).eq('user_id', user.id).maybeSingle();
        const serverCopy = fresh ? (await mapResumeDbRows([fresh as never]))[0] : null;
        throw new ApiError('VERSION_CONFLICT', 'This resume was updated in another tab or device. Compare both copies below — nothing is lost.', 409, { serverCopy });
      }
      if (msg.includes('RESUME_LIMIT_REACHED')) {
        throw new ApiError('RESUME_LIMIT_REACHED', 'Resume limit reached. See Pricing for plan limits.', 402, { plans: await loadActivePlanSummaries() });
      }
      throw saveErr;
    }

    // If template_id or paper changed, persist via UPDATE without bumping version twice.
    if (templateChanged || body.paper !== undefined) {
      const { error: uErr } = await sb
        .from('resumes')
        .update(directUpdate)
        .eq('id', id)
        .eq('user_id', user.id)
        .eq('version', (saved as { version: number }).version);
      if (uErr) throw uErr;
    }

    const { data: row } = await sb.from('resumes').select('*, resume_templates(slug, name, tier, class)').eq('id', id).eq('user_id', user.id).maybeSingle();
    const resume = row ? (await mapResumeDbRows([row as never]))[0] : null;
    return jsonOk({ resume, version: resume?.version ?? (saved as { version: number }).version, updatedAt: resume?.updatedAt });
  } catch (err) {
    return jsonError(err, requestId);
  }
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  const requestId = getRequestId(request);
  try {
    const { id } = await context.params;
    if (!z.string().uuid().safeParse(id).success) throw new ApiError('RESUME_NOT_FOUND', 'Resume not found.', 404);
    const user = await requireUser({ allowAnonymous: true });
    const sb = await createServerSupabaseClient();
    const { data, error } = await sb
      .from('resumes')
      .update({ deleted_at: new Date().toISOString(), is_primary: false })
      .eq('id', id)
      .eq('user_id', user.id)
      .is('deleted_at', null)
      .select('id');
    if (error) throw error;
    if (!data || data.length === 0) throw new ApiError('RESUME_NOT_FOUND', 'Resume not found or already deleted.', 404);
    return jsonOk({ ok: true, purgeAfterDays: 7, message: 'Resume moved to deleted items. Data and linked files are purged permanently after 7 days.' });
  } catch (err) {
    return jsonError(err, requestId);
  }
}
