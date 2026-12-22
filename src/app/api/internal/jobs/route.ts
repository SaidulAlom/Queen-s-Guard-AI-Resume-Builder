import { z } from 'zod';
import { getServerEnv } from '@/lib/env';
import { verifyCronBearer } from '@/lib/security/csrf';
import { getRequestId, jsonError, jsonOk } from '@/lib/api';
import { runDueJobs, runRetentionMaintenance } from '@/lib/jobs/runner';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const bodySchema = z.object({
  mode: z.enum(['due_jobs', 'retention', 'all']).default('all'),
  limit: z.number().int().min(1).max(100).optional(),
});

async function handle(request: Request) {
  const requestId = getRequestId(request);
  try {
    const env = getServerEnv();
    if (!env.cronSecret || !verifyCronBearer(request.headers.get('authorization'), env.cronSecret)) {
      return new Response(
        JSON.stringify({ error: { code: 'UNAUTHORIZED_CRON', message: 'Valid Authorization: Bearer <CRON_SECRET> is required.', requestId } }),
        { status: 401, headers: { 'content-type': 'application/json' } },
      );
    }

    const raw = await request.json().catch(() => ({}));
    const parsed = bodySchema.safeParse(raw);
    const opts = parsed.success ? parsed.data : { mode: 'all' as const, limit: 20 };

    const out: { jobs?: unknown; retention?: unknown; at: string } = { at: new Date().toISOString() };
    if (opts.mode === 'due_jobs' || opts.mode === 'all') out.jobs = await runDueJobs({ limit: opts.limit ?? 20 });
    if (opts.mode === 'retention' || opts.mode === 'all') out.retention = await runRetentionMaintenance();
    return jsonOk(out);
  } catch (err) {
    return jsonError(err, requestId);
  }
}

export async function POST(request: Request) {
  return handle(request);
}

// Vercel Cron issues GET requests; accept GET too with the exact same Bearer secret check.
export async function GET(request: Request) {
  return handle(request);
}
