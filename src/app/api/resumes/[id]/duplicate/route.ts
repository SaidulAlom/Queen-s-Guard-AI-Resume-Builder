import { z } from 'zod';
import { requireUser } from '@/lib/auth';
import { ApiError, getRequestId, jsonError, jsonOk, parseJsonBody } from '@/lib/api';
import { createAdminSupabaseClient, createServerSupabaseClient } from '@/lib/supabase/server';
import { mapResumeDbRows } from '@/lib/server-resumes';

export const dynamic = 'force-dynamic';

const dupSchema = z.object({
  title: z.string().trim().max(120).optional(),
  templateSlug: z.string().trim().max(80).optional(),
  content: z.unknown().optional(),
  design: z.unknown().optional(),
});

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const requestId = getRequestId(request);
  try {
    const { id } = await context.params;
    if (!z.string().uuid().safeParse(id).success) throw new ApiError('RESUME_NOT_FOUND', 'Resume not found.', 404);
    const user = await requireUser({ allowAnonymous: true });
    const body: z.infer<typeof dupSchema> = await parseJsonBody(request, dupSchema).then((v) => v, (err: unknown) => {
      if (err instanceof ApiError && err.code === 'INVALID_JSON') return {} as z.infer<typeof dupSchema>;
      throw err;
    });
    const sb = await createServerSupabaseClient();
    const { data: src, error: sErr } = await sb
      .from('resumes')
      .select('*, resume_templates(slug, name, tier, class)')
      .eq('id', id)
      .eq('user_id', user.id)
      .is('deleted_at', null)
      .maybeSingle();
    if (sErr) throw sErr;
    if (!src) throw new ApiError('RESUME_NOT_FOUND', 'Resume not found.', 404);

    const admin = createAdminSupabaseClient();
    const { data: tpl } = await admin.from('resume_templates').select('id').eq('slug', body.templateSlug ?? (src.design as { templateSlug?: string } | null)?.templateSlug ?? src.template_id).eq('active', true).maybeSingle();
    const templateId = tpl?.id ?? src.template_id;
    const cleanTitle = (body.title ?? `${src.title} (copy)`).slice(0, 120);

    const { data, error } = await sb
      .from('resumes')
      .insert({
        user_id: user.id,
        title: cleanTitle || `${src.title} (copy)`,
        template_id: templateId,
        content: (body.content as Record<string, unknown> | undefined) ?? src.content,
        design: { ...(src.design as Record<string, unknown>), ...(body.design as Record<string, unknown> | undefined), ...((body.templateSlug ? { templateSlug: body.templateSlug } : {}) as Record<string, unknown>) },
        paper: src.paper,
        parent_id: src.id,
        is_primary: false,
      })
      .select('*, resume_templates(slug, name, tier, class)')
      .single();
    if (error) {
      if (String(error.message ?? '').includes('RESUME_LIMIT_REACHED')) {
        throw new ApiError('RESUME_LIMIT_REACHED', 'Your current plan does not allow more active resumes. Delete an old resume or see Pricing for Pro limits.', 402);
      }
      throw error;
    }
    const mapped = (await mapResumeDbRows([data as never]))[0]!;
    return jsonOk({ resume: mapped }, { status: 201 });
  } catch (err) {
    return jsonError(err, requestId);
  }
}
