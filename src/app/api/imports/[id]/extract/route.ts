import { z } from 'zod';
import { requireUser } from '@/lib/auth';
import { ApiError, getClientIp, getRequestId, jsonError, jsonOk, parseJsonBody } from '@/lib/api';
import { createAdminSupabaseClient } from '@/lib/supabase/server';
import { getStorageAdapter } from '@/lib/storage/adapter';
import { extractResumeUploadText, buildRuleBasedDraft } from '@/lib/upload/inspect';
import { runAiTask } from '@/lib/ai/gateway';
import { parseResumeContent } from '@/features/resume/schema';

export const dynamic = 'force-dynamic';

const extractSchema = z.object({
  consentId: z.string().uuid().optional().nullable(),
  useAi: z.boolean().optional().default(false),
});

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const requestId = getRequestId(request);
  try {
    const { id } = await context.params;
    if (!z.string().uuid().safeParse(id).success) throw new ApiError('IMPORT_NOT_FOUND', 'Upload not found.', 404);
    const user = await requireUser({ allowAnonymous: true });
    const body = await parseJsonBody(request, extractSchema);
    const admin = createAdminSupabaseClient();
    const { data: row, error } = await admin
      .from('uploads')
      .select('id, bucket, path, original_name, mime, status, expires_at')
      .eq('id', id)
      .eq('user_id', user.id)
      .maybeSingle();
    if (error) throw error;
    if (!row || row.status === 'deleted') throw new ApiError('IMPORT_NOT_FOUND', 'Upload not found or already deleted.', 404);
    if (row.expires_at && Date.parse(row.expires_at) < Date.now()) {
      throw new ApiError('UPLOAD_EXPIRED', 'This upload passed its 24-hour retention window and was scheduled for deletion. Please upload your file again.', 410);
    }

    const buf = await getStorageAdapter().get(row.bucket as 'resume-imports', row.path);
    if (!buf) throw new ApiError('FILE_REMOVED', 'The original upload file is no longer stored. Please upload it again.', 410);
    const ext = await extractResumeUploadText(row.original_name, row.mime, buf);
    const text = ext.text;
    if (!text || text.trim().length < 30) {
      await admin.from('uploads').update({ status: 'failed', error_code: 'NO_EXTRACTABLE_TEXT' }).eq('id', id).eq('user_id', user.id);
      throw new ApiError('NO_EXTRACTABLE_TEXT', 'We couldn’t extract readable text from this file.', 422);
    }

    const ruleDraft = buildRuleBasedDraft(text);
    await admin.from('uploads').update({ status: 'extracting', extracted_text: text.slice(0, 60000) }).eq('id', id).eq('user_id', user.id);

    if (body.useAi) {
      if (!body.consentId) throw new ApiError('AI_CONSENT_REQUIRED', 'Choose and confirm an AI provider consent before using AI-assisted mapping, or use the free server-side field mapper.', 403);
      const { data: consentRow } = await admin.from('consents').select('id, provider, withdrawn_at').eq('id', body.consentId).eq('user_id', user.id).maybeSingle();
      if (!consentRow || consentRow.withdrawn_at) {
        throw new ApiError('AI_CONSENT_REQUIRED', 'That AI consent is no longer active. Review AI consent below (or use free local mapping).', 403);
      }

      let draftContent = ruleDraft.content;
      let aiUsed = false;
      let creditsUsed = 0;
      let aiNote: string | undefined;
      try {
        const key = request.headers.get('idempotency-key') || crypto.randomUUID();
        const result = await runAiTask({
          user,
          task: 'extract_import',
          body: {
            content: ruleDraft.content,
            extraFactsText: text.slice(0, 45000),
            provider: consentRow.provider as 'gemini' | 'openai' | 'anthropic',
          },
          idempotencyKey: key.slice(0, 150),
          requestId,
          ip: getClientIp(request),
        });
        const first = result.suggestions.find((s) => s.targetId === 'resume_draft');
        if (first) {
          draftContent = parseResumeContent(JSON.parse(first.after));
          creditsUsed = result.creditsUsed;
          aiNote = result.warningMessage || result.providerLabel;
          aiUsed = result.mode === 'live_provider';
        }
      } catch (err) {
        aiNote = `${err instanceof ApiError ? err.message : 'AI mapping failed.'} Showing the free field mapping instead so you can still review your resume.`;
      }

      await admin.from('uploads').update({
        status: 'ready',
        draft_content: draftContent,
        method: aiUsed ? 'ai' : 'rule',
        consent_id: consentRow.id,
        pages: ext.pages,
        pages_estimated: ext.pagesEstimated,
        error_code: null,
      }).eq('id', id).eq('user_id', user.id);

      return jsonOk({
        importId: id,
        draft: draftContent,
        summaryOfFindings: [
          ...ruleDraft.summaryOfFindings,
          aiNote ?? 'Fields mapped for your review.',
          'Check every date, employer and degree against your original file before applying.',
        ],
        sourceText: text.slice(0, 30000),
        pages: ext.pages,
        expiresAt: row.expires_at,
        aiUsed,
        creditsUsed,
      });
    }

    // Default: free deterministic mapping on our server — 0 AI credits and no external provider needed.
    await admin.from('uploads').update({
      status: 'ready',
      draft_content: ruleDraft.content,
      method: 'rule',
      pages: ext.pages,
      pages_estimated: ext.pagesEstimated,
      error_code: null,
    }).eq('id', id).eq('user_id', user.id);

    return jsonOk({
      importId: id,
      draft: ruleDraft.content,
      summaryOfFindings: [
        ...ruleDraft.summaryOfFindings,
        'Mapped by deterministic rules on our server — 0 AI credits used and nothing sent to any AI provider.',
        'Review side-by-side and edit anything that landed in the wrong field before applying.',
      ],
      sourceText: text.slice(0, 30000),
      pages: ext.pages,
      expiresAt: row.expires_at,
      aiUsed: false,
      creditsUsed: 0,
    });
  } catch (err) {
    return jsonError(err, requestId);
  }
}
