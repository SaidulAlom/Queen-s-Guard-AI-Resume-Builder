import { z } from 'zod';
import { requireUser } from '@/lib/auth';
import { ApiError, getRequestId, jsonError, jsonOk, parseJsonBody } from '@/lib/api';
import { createAdminSupabaseClient, createServerSupabaseClient } from '@/lib/supabase/server';
import { resumeContentSchema, type ResumeContent } from '@/features/resume/schema';
import { scoreResume, SCORING_VERSION } from '@/features/ats/scoring';
import { fetchOwnResumeRow } from '@/lib/server-resumes';

export const dynamic = 'force-dynamic';

const analyzeSchema = z.object({
  resumeId: z.string().uuid().optional(),
  content: resumeContentSchema.optional(),
  templateClass: z.enum(['ATS', 'Visual']).optional(),
  jd: z.string().max(8000).optional().nullable(),
  jobDescriptionId: z.string().uuid().optional().nullable(),
  jdTitle: z.string().max(200).optional(),
  jdCompany: z.string().max(200).optional(),
  saveJobDescription: z.boolean().optional(),
});

export async function POST(request: Request) {
  const requestId = getRequestId(request);
  try {
    const user = await requireUser({ allowAnonymous: true });
    const body = await parseJsonBody(request, analyzeSchema, 3_000_000);
    if (!body.resumeId && !body.content) {
      throw new ApiError('RESUME_REQUIRED', 'Provide a resumeId or resume content to analyse.', 422);
    }

    const sb = await createServerSupabaseClient();
    let content: ResumeContent | undefined = body.content;
    let templateClass: 'ATS' | 'Visual' = body.templateClass ?? 'ATS';
    if (body.resumeId) {
      const ownRow = await fetchOwnResumeRow(sb, user.id, body.resumeId);
      if (!ownRow) throw new ApiError('RESUME_NOT_FOUND', 'We could not find that resume in your account.', 404);
      if (!content) content = ownRow.content as ResumeContent;
      if (!body.templateClass) templateClass = ownRow.resume_templates?.class ?? templateClass;
    }
    if (!content) throw new ApiError('RESUME_REQUIRED', 'No resume content available.', 422);

    const jdText = (body.jd ?? '').trim();
    let jobDescriptionId: string | null = body.jobDescriptionId ?? null;
    if (jobDescriptionId) {
      const admin = createAdminSupabaseClient();
      const { data: jdRow } = await admin.from('job_descriptions').select('id, user_id, content').eq('id', jobDescriptionId).eq('user_id', user.id).maybeSingle();
      if (jdRow && !jdText) {
        // Use stored JD text when only an ID was provided
      } else if (!jdRow) {
        jobDescriptionId = null;
      }
    }
    if (jdText && body.saveJobDescription && !body.jobDescriptionId) {
      const admin = createAdminSupabaseClient();
      const { extractJdKeywords } = await import('@/features/ats/scoring');
      const kw = extractJdKeywords(jdText);
      const { data: jdIns } = await admin
        .from('job_descriptions')
        .insert({
          user_id: user.id,
          title: (body.jdTitle || 'Target role').slice(0, 200),
          company: (body.jdCompany || '').slice(0, 200),
          content: jdText.slice(0, 8000),
          keywords: kw,
        })
        .select('id')
        .maybeSingle();
      if (jdIns?.id) jobDescriptionId = jdIns.id;
    }

    const report = scoreResume({
      content,
      templateClass,
      ...(jdText ? { jobDescription: jdText } : {}),
    });

    let reportId: string | null = null;
    const admin = createAdminSupabaseClient();
    const { data: inserted } = await admin
      .from('ats_reports')
      .insert({
        user_id: user.id,
        resume_id: body.resumeId ?? null,
        job_description_id: jobDescriptionId,
        jd_text: jdText ? jdText.slice(0, 8000) : null,
        score: report.score,
        score_label: report.scoreLabel,
        breakdown: report.breakdown,
        keyword_matches: report.keywordMatches,
        missing_keywords: report.missingKeywords,
        formatting_issues: report.formattingIssues,
        fixes: report.fixes,
        scoring_version: SCORING_VERSION,
      })
      .select('id')
      .maybeSingle();
    if (inserted?.id) reportId = inserted.id;

    return jsonOk({ reportId, report });
  } catch (err) {
    return jsonError(err, requestId);
  }
}

export async function GET(request: Request) {
  const requestId = getRequestId(request);
  try {
    const user = await requireUser({ allowAnonymous: true });
    const url = new URL(request.url);
    const resumeId = url.searchParams.get('resumeId');
    const sb = await createServerSupabaseClient();
    let q = sb
      .from('ats_reports')
      .select('id, resume_id, score, score_label, created_at, jd_text')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false })
      .limit(15);
    if (resumeId && z.string().uuid().safeParse(resumeId).success) q = q.eq('resume_id', resumeId);
    const { data, error } = await q;
    if (error) throw error;
    return jsonOk({ reports: data ?? [] });
  } catch (err) {
    return jsonError(err, requestId);
  }
}
