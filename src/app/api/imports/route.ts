import { requireUser } from '@/lib/auth';
import { ApiError, getClientIp, getRequestId, jsonError, jsonOk } from '@/lib/api';
import { createAdminSupabaseClient } from '@/lib/supabase/server';
import { getStorageAdapter } from '@/lib/storage/adapter';
import { validateUploadBuffer, extractResumeUploadText, MAX_UPLOAD_BYTES } from '@/lib/upload/inspect';
import { sha256Hex } from '@/lib/security/crypto';
import { getServerEnv } from '@/lib/env';

export const dynamic = 'force-dynamic';

const UPLOAD_ERRORS: Record<string, { code: string; message: string; status: number }> = {
  FILE_TOO_LARGE: { code: 'FILE_TOO_LARGE', message: 'That file is over 5 MB. Export a smaller PDF or DOCX (maximum 5 MB) and try again.', status: 413 },
  EMPTY_FILE: { code: 'EMPTY_FILE', message: 'That file is empty (0 bytes). Choose a non-empty PDF or DOCX file.', status: 422 },
  TOO_MANY_PAGES: { code: 'TOO_MANY_PAGES', message: 'Uploads are limited to 10 pages. Please upload a shorter version or paste your text.', status: 422 },
  BAD_MAGIC_BYTES: { code: 'INVALID_FILE_TYPE', message: 'Only real PDF (.pdf) or Word (.docx) files are accepted. .doc, images or renamed files can’t be used here.', status: 422 },
  NOT_REAL_DOCX: { code: 'INVALID_FILE_TYPE', message: 'That file is named .docx but isn’t a real Word document archive.', status: 422 },
  MIME_OR_EXTENSION_MISMATCH_PDF: { code: 'INVALID_FILE_TYPE', message: 'File type mismatch — please upload a genuine PDF named with .pdf.', status: 422 },
  MIME_OR_EXTENSION_MISMATCH_DOCX: { code: 'INVALID_FILE_TYPE', message: 'File type mismatch — please upload a genuine Word document named with .docx.', status: 422 },
};

function toUploadApiError(err: unknown): ApiError {
  const key = err instanceof Error ? err.message : '';
  const found = UPLOAD_ERRORS[key] ?? Object.entries(UPLOAD_ERRORS).find(([k]) => key.startsWith(k));
  if (found) { const info = Array.isArray(found) ? found[1] : found; return new ApiError(info.code, info.message, info.status); }
  return new ApiError('FILE_UNREADABLE', 'We couldn’t read text from that file. It may be password-protected or a scanned image PDF without a text layer (scanned OCR is on our V2 roadmap). Please upload an unencrypted PDF/DOCX with selectable text.', 422);
}

export async function POST(request: Request) {
  const requestId = getRequestId(request);
  try {
    const user = await requireUser({ allowAnonymous: true });
    const ipHash = sha256Hex(`upload-ip:${getClientIp(request)}:${getServerEnv().rateLimitHashSalt}`);
    const admin = createAdminSupabaseClient();
    const { data: rlOk } = await admin.rpc('check_rate_limit', { p_key_hash: `imports_ip_h:${ipHash}`, p_limit: 20, p_window_seconds: 3600 });
    if (rlOk === false) throw new ApiError('RATE_LIMITED', 'Too many upload attempts from this network in an hour. Please try again later.', 429);

    let form: FormData;
    try {
      form = await request.formData();
    } catch {
      throw new ApiError('INVALID_MULTIPART', 'Send the file as multipart form data using field name "file".', 422);
    }
    const fileEntry = form.get('file');
    if (!fileEntry || typeof fileEntry === 'string') throw new ApiError('FILE_REQUIRED', 'Choose a PDF (.pdf) or Word (.docx) file to upload.', 422);
    const file = fileEntry as File;
    const originalName = (file.name || 'resume.pdf').slice(0, 180);
    const extIsPdf = originalName.toLowerCase().endsWith('.pdf');
    const declaredMime = !file.type || file.type === 'application/octet-stream'
      ? (extIsPdf ? 'application/pdf' : originalName.toLowerCase().endsWith('.docx') ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' : (file.type || ''))
      : file.type;

    const buf = Buffer.from(await file.arrayBuffer());
    let validated: { kind: 'pdf' | 'docx'; mime: string };
    try {
      validated = validateUploadBuffer(originalName, declaredMime, buf);
    } catch (err) {
      throw toUploadApiError(err);
    }
    void MAX_UPLOAD_BYTES;

    let pages = 1;
    let pagesEstimated = false;
    try {
      const ext = await extractResumeUploadText(originalName, validated.mime, buf);
      pages = ext.pages;
      pagesEstimated = ext.pagesEstimated;
      if (!ext.text || ext.text.replace(/\s+/g, '').length < 40) {
        throw new Error('SCANNED_NO_TEXT');
      }
    } catch (err) {
      if (err instanceof Error && err.message === 'SCANNED_NO_TEXT') {
        throw new ApiError('SCANNED_NO_TEXT', 'This PDF appears to be a scanned image with no selectable text. Image-based OCR import is on our V2 roadmap — for now please upload a text-based PDF/DOCX or type your details in the builder.', 422);
      }
      throw toUploadApiError(err);
    }

    const importId = crypto.randomUUID();
    const extName = validated.kind === 'pdf' ? 'pdf' : 'docx';
    const storagePath = `${user.id}/${importId}.${extName}`;
    const bucket = 'resume-imports';
    const adapter = getStorageAdapter();
    try {
      await adapter.put({ bucket, path: storagePath, data: buf, contentType: validated.mime });
    } catch {
      throw new ApiError('STORAGE_UNAVAILABLE', 'Could not store the private file securely right now. Please try again.', 503);
    }

    const expiresAt = new Date(Date.now() + 24 * 3600 * 1000).toISOString();
    const { error: insErr } = await admin.from('uploads').insert({
      id: importId,
      user_id: user.id,
      bucket,
      path: storagePath,
      original_name: originalName,
      mime: validated.mime,
      size: buf.byteLength,
      pages,
      pages_estimated: pagesEstimated,
      status: 'uploaded',
      expires_at: expiresAt,
      method: validated.kind,
    });
    if (insErr) {
      await adapter.remove(bucket, [storagePath]).catch(() => undefined);
      throw insErr;
    }

    return jsonOk({
      importId,
      fileName: originalName,
      pages,
      sizeBytes: buf.byteLength,
      expiresAt,
      retentionNote: 'Your original file is private and auto-deleted after 24 hours. Nothing is added to your resume without your review.',
    }, { status: 201 });
  } catch (err) {
    return jsonError(err, requestId);
  }
}
