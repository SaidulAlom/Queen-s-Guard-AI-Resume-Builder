import { z } from 'zod';
import { requireUser } from '@/lib/auth';
import { ApiError, getRequestId, jsonError, jsonOk, parseJsonBody } from '@/lib/api';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { mapResumeDbRows } from '@/lib/server-resumes';

export const dynamic = 'force-dynamic';

const restoreSchema = z.object({
  restoreVersion: z.number().int().min(1),
  expectedVersion: z.number().int().min(1),
});

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const requestId = getRequestId(request);
  try {
    const { id } = await context.params;
    if (!z.string().uuid().safeParse(id).success) throw new ApiError('RESUME_NOT_FOUND', 'Resume not found.', 404);
    const user = await requireUser({ allowAnonymous: true });
    const sb = await createServerSupabaseClient();
    const { data, error } = await sb
      .from('resume_versions')
      .select('id, version, title, content, design, created_at')
      .eq('resume_id', id)
      .eq('user_id', user.id)
      .order('version', { ascending: false })
      .limit(20);
    if (error) throw error;
    return jsonOk({
      versions: (data ?? []).map((v) => ({
        id: v.id,
        version: v.version,
        title: v.title,
        content: v.content,
        design: v.design,
        createdAt: v.created_at,
      })),
    });
  } catch (err) {
    return jsonError(err, requestId);
  }
}

// Restoring creates a brand-new version (US-06); history is never rewritten.
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const requestId = getRequestId(request);
  try {
    const { id } = await context.params;
    if (!z.string().uuid().safeParse(id).success) throw new ApiError('RESUME_NOT_FOUND', 'Resume not found.', 404);
    const user = await requireUser({ allowAnonymous: true });
    const body = await parseJsonBody(request, restoreSchema);
    const sb = await createServerSupabaseClient();
    const { data: snap, error: snapErr } = await sb
      .from('resume_versions')
      .select('version, title, content, design')
      .eq('resume_id', id)
      .eq('user_id', user.id)
      .eq('version', body.restoreVersion)
      .maybeSingle();
    if (snapErr) throw snapErr;
    if (!snap) throw new ApiError('VERSION_NOT_FOUND', 'That saved snapshot was not found (only the last 20 snapshots are kept).', 404);

    const { data: saved, error: saveErr } = await sb.rpc('save_resume', {
      p_resume_id: id,
      p_title: snap.title,
      p_content: snap.content,
      p_design: snap.design,
      p_paper: null,
      p_expected_version: body.expectedVersion,
    });
    if (saveErr) {
      if (saveErr.code === '40001' || String(saveErr.message).includes('VERSION_CONFLICT')) {
        const { data: fresh } = await sb.from('resumes').select('*, resume_templates(slug, name, tier, class)').eq('id', id).eq('user_id', user.id).maybeSingle();
        throw new ApiError('VERSION_CONFLICT', 'Resume changed since you opened this version. Reload the latest version before restoring.', 409, {
          serverCopy: fresh ? (await mapResumeDbRows([fresh as never]))[0] : null,
        });
      }
      throw saveErr;
    }
    const { data: row } = await sb.from('resumes').select('*, resume_templates(slug, name, tier, class)').eq('id', id).eq('user_id', user.id).maybeSingle();
    const resume = row ? (await mapResumeDbRows([row as never]))[0]! : null;
    return jsonOk({ restoredFromVersion: snap.version, version: (saved as { version: number }).version, resume });
  } catch (err) {
    return jsonError(err, requestId);
  }
}
