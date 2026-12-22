import { z } from 'zod';
import { requireUser } from '@/lib/auth';
import { ApiError, getRequestId, jsonError, jsonOk, parseJsonBody } from '@/lib/api';
import { createAdminSupabaseClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

const createSchema = z.object({
  title: z.string().trim().min(1).max(120).default('My cover letter'),
  resumeId: z.string().uuid().nullable().optional(),
  company: z.string().trim().max(180).default(''),
  roleTitle: z.string().trim().max(160).default(''),
  tone: z.enum(['formal', 'friendly', 'confident', 'concise']).default('formal'),
  content: z.string().min(10).max(30_000).default('Dear Hiring Manager,\n\nI would welcome the chance to discuss my experience.'),

  factIds: z.array(z.string().max(120)).max(100).optional().default([]),
});

export async function GET(request: Request) {
  const requestId = getRequestId(request);
  try {
    const user = await requireUser({ allowAnonymous: true });
    const admin = createAdminSupabaseClient();
    const { data, error } = await admin
      .from('cover_letters')
      .select('id, title, company, role_title, tone, resume_id, content, fact_ids, version, created_at, updated_at')
      .eq('user_id', user.id)
      .order('updated_at', { ascending: false })
      .limit(100);
    if (error) throw error;
    return jsonOk({ coverLetters: data ?? [] });
  } catch (err) {
    return jsonError(err, requestId);
  }
}

export async function POST(request: Request) {
  const requestId = getRequestId(request);
  try {
    const user = await requireUser({ allowAnonymous: true });
    const body = await parseJsonBody(request, createSchema, 100_000);
    const admin = createAdminSupabaseClient();
    if (body.resumeId) {
      const { data: own } = await admin.from('resumes').select('id').eq('id', body.resumeId).eq('user_id', user.id).is('deleted_at', null).maybeSingle();
      if (!own) throw new ApiError('RESUME_NOT_FOUND', 'Choose one of your own resumes (or no linked resume).', 404);
    }
    const { data, error } = await admin.from('cover_letters').insert({
      user_id: user.id,
      title: body.title,
      resume_id: body.resumeId ?? null,
      company: body.company,
      role_title: body.roleTitle,
      tone: body.tone,
      content: body.content,
      fact_ids: body.factIds,
    }).select('id, title, company, role_title, tone, resume_id, content, fact_ids, version, created_at, updated_at').single();
    if (error) throw error;
    return jsonOk({ coverLetter: data }, { status: 201 });
  } catch (err) {
    return jsonError(err, requestId);
  }
}
