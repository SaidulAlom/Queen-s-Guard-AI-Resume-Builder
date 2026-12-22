import { z } from 'zod';
import { requireUser } from '@/lib/auth';
import { ApiError, getRequestId, jsonError, jsonOk, parseJsonBody } from '@/lib/api';
import { createAdminSupabaseClient } from '@/lib/supabase/server';
import { parseResumeContent } from '@/features/resume/schema';
import { buildFactLedger } from '@/features/resume/facts';
import { buildFactLockedCoverLetter } from '@/lib/cover-letter-builder';
import { wordCount } from '@/lib/utils';

export const dynamic = 'force-dynamic';

const schema = z.object({
  resumeId: z.string().uuid().optional(),
  content: z.record(z.string(), z.unknown()).optional(),
  company: z.string().trim().max(180).optional().default(''),
  roleTitle: z.string().trim().max(160).optional().default(''),
  tone: z.enum(['formal', 'friendly', 'confident', 'concise']).default('formal'),
});

/** Free deterministic fact-locked cover letter draft — 0 credits, no external AI, no consent gate needed. */
export async function POST(request: Request) {
  const requestId = getRequestId(request);
  try {
    const user = await requireUser({ allowAnonymous: true });
    const body = await parseJsonBody(request, schema, 1_500_000);
    let content = body.content ? parseResumeContent(body.content) : null;
    if (!content && body.resumeId) {
      const { data } = await createAdminSupabaseClient().from('resumes').select('content').eq('id', body.resumeId).eq('user_id', user.id).is('deleted_at', null).maybeSingle();
      if (!data) throw new ApiError('RESUME_NOT_FOUND', 'Choose one of your own resumes.', 404);
      content = parseResumeContent(data.content);
    }
    if (!content) throw new ApiError('CONTENT_REQUIRED', 'Provide a resume or choose a saved resume to build the letter from.', 422);

    const ledger = buildFactLedger(content);
    const built = buildFactLockedCoverLetter({ content, ledger, company: body.company, roleTitle: body.roleTitle, tone: body.tone });
    return jsonOk({
      content: built.content,
      plainText: built.plainText,
      wordCount: wordCount(built.plainText),
      factIds: built.factIds,
      aiUsed: false,
      creditsUsed: 0,
      modeLabel: 'Rule-based fact-locked letter built only from facts in your resume on our server — 0 credits used and nothing sent to an AI provider.',
    });
  } catch (err) {
    return jsonError(err, requestId);
  }
}
