import { z } from 'zod';
import { requireUser } from '@/lib/auth';
import { ApiError, getRequestId, jsonError, jsonOk, parseJsonBody } from '@/lib/api';
import { createAdminSupabaseClient, createServerSupabaseClient } from '@/lib/supabase/server';
import { resumeContentSchema, resumeDesignSchema, createEmptyResumeContent, ensureSectionOrder } from '@/features/resume/schema';
import { createDefaultDesign, getTemplateBySlug } from '@/features/templates/catalog';
import { mapResumeDbRows, loadActivePlanSummaries } from '@/lib/server-resumes';

export const dynamic = 'force-dynamic';

const createResumeSchema = z.object({
  title: z.string().trim().min(1).max(120).default('My resume'),
  templateSlug: z.string().trim().min(1).max(80).optional(),
  flow: z.enum(['fresher', 'experienced', 'career_switch', 'general']).optional(),
  content: resumeContentSchema.optional(),
  design: resumeDesignSchema.optional(),
  paper: z.enum(['A4', 'Letter']).optional(),
  parentId: z.string().uuid().nullable().optional(),
});

export async function GET(request: Request) {
  const requestId = getRequestId(request);
  try {
    const user = await requireUser({ allowAnonymous: true });
    const sb = await createServerSupabaseClient();
    const url = new URL(request.url);
    const includeDeleted = url.searchParams.get('includeDeleted') === '1';
    let q = sb
      .from('resumes')
      .select('*, resume_templates(slug, name, tier, class)')
      .eq('user_id', user.id)
      .order('updated_at', { ascending: false })
      .limit(100);
    if (!includeDeleted) q = q.is('deleted_at', null);
    const { data, error } = await q;
    if (error) throw error;
    const resumes = await mapResumeDbRows((data ?? []) as never);
    return jsonOk({ resumes });
  } catch (err) {
    return jsonError(err, requestId);
  }
}

export async function POST(request: Request) {
  const requestId = getRequestId(request);
  try {
    const user = await requireUser({ allowAnonymous: true });
    const body = await parseJsonBody(request, createResumeSchema);
    const flow = body.flow ?? 'general';
    const chosenSlug = getTemplateBySlug(body.templateSlug || (flow === 'fresher' ? 'fresher' : 'ats-classic'))?.slug ?? 'ats-classic';
    const admin = createAdminSupabaseClient();
    const { data: tplRow, error: tplErr } = await admin
      .from('resume_templates')
      .select('id, slug, active')
      .eq('slug', chosenSlug)
      .eq('active', true)
      .maybeSingle();
    if (tplErr || !tplRow) throw new ApiError('TEMPLATE_UNAVAILABLE', 'That template is not active right now. Choose an active template.', 422);

    const defaultContent = body.content ?? createEmptyResumeContent(flow === 'general' && chosenSlug === 'fresher' ? 'fresher' : flow);
    const content = ensureSectionOrder(defaultContent);
    const design = { ...createDefaultDesign(chosenSlug), ...(body.design ?? {}), templateSlug: chosenSlug };
    const title = body.title || `${content.personal.fullName ? `${content.personal.fullName} — ` : ''}Resume`.slice(0, 120) || 'My resume';

    const sb = await createServerSupabaseClient();
    const { data, error } = await sb
      .from('resumes')
      .insert({
        user_id: user.id,
        title,
        template_id: tplRow.id,
        content,
        design,
        paper: body.paper ?? 'A4',
        parent_id: body.parentId ?? null,
        is_primary: false,
      })
      .select('*, resume_templates(slug, name, tier, class)')
      .single();

    if (error) {
      if (String(error.message ?? '').includes('RESUME_LIMIT_REACHED')) {
        const plans = await loadActivePlanSummaries();
        const freePlan = plans.find((p) => p.code === 'free');
        throw new ApiError(
          'RESUME_LIMIT_REACHED',
          `Your plan includes up to ${freePlan?.resumeLimit ?? 1} active resume on Free. Restore/delete an older resume, or upgrade for a higher limit — see Pricing for exact plan limits.`,
          402,
          { plans },
        );
      }
      throw error;
    }

    // Touch guest activity so 30-day guest expiry tracks last activity.
    if (user.isAnonymous) {
      const exp = new Date(Date.now() + 30 * 86400_000).toISOString();
      await admin.from('profiles').update({ guest_expires_at: exp, updated_at: new Date().toISOString() }).eq('user_id', user.id);
    }

    const resumes = await mapResumeDbRows([data as never]);
    return jsonOk({ resume: resumes[0] }, { status: 201 });
  } catch (err) {
    return jsonError(err, requestId);
  }
}
