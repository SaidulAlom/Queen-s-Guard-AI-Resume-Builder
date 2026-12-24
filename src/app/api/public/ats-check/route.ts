import { scoreResume, ATS_DISCLAIMER } from '@/features/ats/scoring';
import { extractResumeUploadText } from '@/lib/upload/inspect';
import { ApiError, getClientIp, getRequestId, jsonError, jsonOk } from '@/lib/api';
import { createAdminSupabaseClient } from '@/lib/supabase/server';
import { sha256Hex } from '@/lib/security/crypto';
import { getServerEnv } from '@/lib/env';
import { isFeatureEnabled } from '@/lib/settings';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const requestId = getRequestId(request);
  try {
    if (!(await isFeatureEnabled('public_free_tools_enabled', true))) {
      throw new ApiError('FEATURE_DISABLED', 'The public free tools are temporarily paused. You can still create a free account to analyse your resume.', 503);
    }

    const contentType = request.headers.get('content-type') ?? '';
    let resumeText = '';
    let jd = '';
    let consent = false;

    if (contentType.includes('multipart/form-data')) {
      const form = await request.formData();
      resumeText = String(form.get('resumeText') ?? '').trim();
      jd = String(form.get('jd') ?? '').trim();
      consent = String(form.get('consent') ?? '') === 'true' || String(form.get('consent') ?? '') === 'on';
      const fileEntry = form.get('file');
      if (fileEntry && typeof fileEntry !== 'string' && fileEntry.size > 0) {
        const file = fileEntry as File;
        const buf = Buffer.from(await file.arrayBuffer());
        try {
          const result = await extractResumeUploadText(file.name, (!file.type || file.type === 'application/octet-stream') ? (file.name.toLowerCase().endsWith('.pdf') ? 'application/pdf' : 'application/vnd.openxmlformats-officedocument.wordprocessingml.document') : file.type, buf);
          resumeText = result.text;
        } catch (err) {
          const code = err instanceof Error ? err.message : 'UPLOAD_INVALID';
          const messages: Record<string, string> = {
            FILE_TOO_LARGE: 'That file is larger than 5 MB. Please export a smaller PDF (maximum 5 MB) or paste your resume text.',
            TOO_MANY_PAGES: 'Uploads are limited to 10 pages. Paste your resume text below or upload a shorter PDF.',
            PAGES_EXCEEDED: 'Uploads are limited to 10 pages.',
            EMPTY_FILE: 'That file is empty.',
            BAD_MAGIC_BYTES: 'Only real PDF or DOCX files are accepted (.pdf or .docx).',
          };
          throw new ApiError('INVALID_UPLOAD', messages[code] || 'We could not read that file. Make sure it is an unencrypted PDF or DOCX under 5 MB with selectable text, or paste your resume text.', 422);
        }
      }
    } else {
      const raw = (await request.json().catch(() => ({}))) as Record<string, unknown>;
      resumeText = typeof raw.resumeText === 'string' ? raw.resumeText.trim() : '';
      jd = typeof raw.jd === 'string' ? raw.jd.trim().slice(0, 8000) : '';
      consent = raw.consent === true;
    }

    if (!consent) {
      throw new ApiError('CONSENT_REQUIRED', 'Please tick the consent box to let us process your resume text for this score.', 422);
    }
    if (resumeText.length < 80) {
      throw new ApiError('RESUME_TEXT_TOO_SHORT', 'Paste or upload at least a short resume (around 80 characters or more) with real sections such as experience or projects.', 422);
    }
    if (resumeText.length > 60_000) resumeText = resumeText.slice(0, 60_000);
    if (jd.length > 8000) jd = jd.slice(0, 8000);

    const ipHash = sha256Hex(`ip:${getClientIp(request)}:${getServerEnv().rateLimitHashSalt}`);
    const admin = createAdminSupabaseClient();
    const { data: allowed } = await admin.rpc('check_rate_limit', {
      p_key_hash: `public_ats_1day:${ipHash}`,
      p_limit: 1,
      p_window_seconds: 86400,
    });
    if (allowed === false) {
      throw new ApiError('DAILY_LIMIT_REACHED', 'You have used today’s free ATS check on this network (1 per day). Sign in with a free account to analyse inside the editor without this public-tool limit.', 429);
    }

    // Reproducible code scoring: score computed from plain text using the same engine & weights.
    const report = scoreResume({ rawText: resumeText, templateClass: 'ATS', ...(jd ? { jobDescription: jd } : {}) });
    return jsonOk({
      score: report.score,
      scoreLabel: report.scoreLabel,
      topFixes: report.fixes.slice(0, 3).map((f) => ({ title: f.title, detail: f.detail })),
      disclaimer: ATS_DISCLAIMER,
      dailyLimitNote: 'Free tool: 1 check per day per network. Sign in (free) for the full breakdown, saved reports and JD tailoring.',
      aiUsed: false,
      scoringVersion: report.scoringVersion,
    });
  } catch (err) {
    return jsonError(err, requestId);
  }
}
