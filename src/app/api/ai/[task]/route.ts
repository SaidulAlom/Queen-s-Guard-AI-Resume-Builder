import { requireUser } from '@/lib/auth';
import { ApiError } from '@/lib/api';
import { getClientIp, getRequestId, jsonError, jsonOk, parseJsonBody, requireIdempotencyKey } from '@/lib/api';
import { runAiTask, aiTaskBodySchema } from '@/lib/ai/gateway';

export const dynamic = 'force-dynamic';

const ALLOWED_TASKS = new Set([
  'summary',
  'bullets',
  'skills',
  'grammar',
  'rewrite',
  'jd_tailor',
  'cover_letter',
  'extract_import',
  'chat_collect',
  'ats_deep',
  'jd_analysis',
]);

export async function POST(request: Request, context: { params: Promise<{ task: string }> }) {
  const requestId = getRequestId(request);
  try {
    const { task } = await context.params;
    const user = await requireUser({ allowAnonymous: true });
    const idempotencyKey = requireIdempotencyKey(request);
    const body = await parseJsonBody(request, aiTaskBodySchema);
    if (!ALLOWED_TASKS.has(task)) throw new ApiError('UNKNOWN_AI_TASK', 'That AI task is not supported. Choose one of the listed tasks.', 422);
    const effectiveTask = task;
    const result = await runAiTask({
      user,
      task: effectiveTask,
      body,
      idempotencyKey,
      requestId,
      ip: getClientIp(request),
    });
    return jsonOk(result);
  } catch (err) {
    return jsonError(err, requestId);
  }
}
