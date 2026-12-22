import { z } from 'zod';
import { requireUser } from '@/lib/auth';
import { getRequestId, jsonError, jsonOk, parseJsonBody } from '@/lib/api';
import { resumeContentSchema, type ResumeFlow } from '@/features/resume/schema';
import {
  guidedCurriculum,
  applyInterviewAnswer,
  isSkipAnswer,
  buildFactOnlySummary,
  type GuidedQuestion,
} from '@/features/resume/guided-interview';

export const dynamic = 'force-dynamic';

const chatSchema = z.object({
  flow: z.enum(['fresher', 'experienced', 'career_switch', 'general']).default('fresher'),
  cursor: z.number().int().min(0).max(30).default(0),
  answer: z.string().max(4000).optional().nullable(),
  currentQuestionId: z.string().max(60).optional().nullable(),
  content: resumeContentSchema.optional(),
});

function firstApplicableQuestion(curriculum: GuidedQuestion[], startCursor: number, content: z.infer<typeof resumeContentSchema>) {
  for (let i = startCursor; i < curriculum.length; i += 1) {
    const q = curriculum[i]!;
    // For experienced/general flow, only ask internship if fresher or missing — curriculum already tailored.
    void content;
    return { q, idx: i };
  }
  return { q: null, idx: curriculum.length };
}

export async function POST(request: Request) {
  const requestId = getRequestId(request);
  try {
    await requireUser({ allowAnonymous: true });
    const body = await parseJsonBody(request, chatSchema);
    const flow = body.flow as ResumeFlow;
    const curriculum = guidedCurriculum(flow);
    let content = body.content ?? undefined;
    if (!content) {
      // Create fresh empty content matching flow order
      const { createEmptyResumeContent } = await import('@/features/resume/schema');
      content = createEmptyResumeContent(flow);
    }

    let summaryMsg: string | null = null;
    let cursor = body.cursor;
    if (body.answer !== undefined && body.answer !== null && body.answer.trim().length > 0) {
      const matchedQ = curriculum.find((q) => q.id === body.currentQuestionId) ?? curriculum[Math.min(cursor, curriculum.length - 1)] ?? null;
      if (matchedQ) {
        const res = applyInterviewAnswer(content, matchedQ, body.answer);
        content = res.next;
        summaryMsg = res.summary;
        const idxInList = curriculum.findIndex((q) => q.id === matchedQ.id);
        cursor = idxInList >= 0 ? idxInList + 1 : cursor + 1;
      }
    }

    // Skip empty default summary step automatically handled via draft if content already has facts.
    const { q: nextQ, idx } = firstApplicableQuestion(curriculum, cursor, content);
    if (nextQ && nextQ.target === 'summary' && !nextQ.question.includes('draft for me')) {
      // no-op placeholder branch retained for clarity
    }
    const suggestedSummaryPreview = nextQ?.target === 'summary' ? buildFactOnlySummary(content) : null;

    return jsonOk({
      reply: summaryMsg ?? (nextQ ? null : 'That’s everything for the guided interview! Review the summary suggestion and your draft, then polish any bullet in the editor.'),
      nextQuestion: nextQ ? { id: nextQ.id, question: nextQ.question, hint: nextQ.hint } : null,
      questionNumber: nextQ ? Math.min(idx + 1, curriculum.length) : curriculum.length,
      totalQuestions: curriculum.length,
      proposedContent: content,
      appliedFactSummary: summaryMsg,
      summaryPreview: suggestedSummaryPreview,
      done: !nextQ,
      mode: 'guided_fact_locked_script',
      costCredits: 0,
      note: isSkipAnswer(body.answer || '') ? 'Skipped cleanly — nothing was invented.' : 'One question at a time. Projects and education come first for freshers; gaps are never hidden with fake dates. Nothing is added to your resume until you confirm.',
    });
  } catch (err) {
    return jsonError(err, requestId);
  }
}
