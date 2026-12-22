import { z } from 'zod';
import { requireUser } from '@/lib/auth';
import { ApiError, getRequestId, jsonError, jsonOk } from '@/lib/api';
import { createAdminSupabaseClient } from '@/lib/supabase/server';
import { getStorageAdapter } from '@/lib/storage/adapter';

export const dynamic = 'force-dynamic';

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const requestId = getRequestId(request);
  try {
    const { id } = await context.params;
    if (!z.string().uuid().safeParse(id).success) throw new ApiError('IMPORT_NOT_FOUND', 'Upload not found.', 404);
    const user = await requireUser({ allowAnonymous: true });
    const admin = createAdminSupabaseClient();
    const { data: row } = await admin
      .from('uploads')
      .select('id, original_name, mime, size, pages, pages_estimated, status, draft_content, extracted_text, expires_at, method, created_at')
      .eq('id', id)
      .eq('user_id', user.id)
      .maybeSingle();
    if (!row) throw new ApiError('IMPORT_NOT_FOUND', 'Upload not found.', 404);
    return jsonOk({
      import: {
        id: row.id,
        fileName: row.original_name,
        mime: row.mime,
        size: row.size,
        pages: row.pages,
        status: row.status,
        draft: row.draft_content,
        sourceText: row.extracted_text ?? '',
        expiresAt: row.expires_at,
        method: row.method,
      },
    });
  } catch (err) {
    return jsonError(err, requestId);
  }
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  const requestId = getRequestId(request);
  try {
    const { id } = await context.params;
    if (!z.string().uuid().safeParse(id).success) throw new ApiError('IMPORT_NOT_FOUND', 'Upload not found.', 404);
    const user = await requireUser({ allowAnonymous: true });
    const admin = createAdminSupabaseClient();
    const { data: row } = await admin.from('uploads').select('bucket, path').eq('id', id).eq('user_id', user.id).maybeSingle();
    if (!row) throw new ApiError('IMPORT_NOT_FOUND', 'Upload not found.', 404);
    await getStorageAdapter().remove(row.bucket as 'resume-imports', [row.path]).catch(() => undefined);
    await admin.from('uploads').update({ status: 'deleted', cleaned_at: new Date().toISOString(), extracted_text: null, draft_content: null }).eq('id', id).eq('user_id', user.id);
    return jsonOk({ ok: true, deletedImmediately: true });
  } catch (err) {
    return jsonError(err, requestId);
  }
}
