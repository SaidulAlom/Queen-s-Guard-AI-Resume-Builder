import { z } from 'zod';
import { getCurrentUser } from '@/lib/auth';
import { ApiError, getClientIp, getRequestId, jsonError, jsonOk, parseJsonBody } from '@/lib/api';
import { createAdminSupabaseClient } from '@/lib/supabase/server';
import { createEmptyResumeContent } from '@/features/resume/schema';
import { buildFactLedger } from '@/features/resume/facts';
import { buildFactLockedCoverLetter } from '@/lib/cover-letter-builder';
import { sha256Hex } from '@/lib/security/crypto';
import { getServerEnv } from '@/lib/env';
import { verifyTurnstileToken } from '@/lib/security/turnstile';
import { isFeatureEnabled } from '@/lib/settings';
import { wordCount } from '@/lib/utils';

export const dynamic = 'force-dynamic';

const schema = z.object({
  fullName: z.string().trim().min(2, 'Enter your real name (2+ characters)').max(100),
  company: z.string().trim().max(180).optional().default(''),
  roleTitle: z.string().trim().min(2, 'Enter the job role you are applying for').max(160),
  tone: z.enum(['formal', 'friendly', 'confident', 'concise']).default('formal'),
  skills: z.string().trim().max(600).optional().default(''),
  highlights: z.string().trim().max(3000).optional().default(''),
  workRole: z.string().trim().max(160).optional().default(''),
  workCompany: z.string().trim().max(180).optional().default(''),
  educationLine: z.string().trim().max(200).optional().default(''),
  turnstileToken: z.string().optional().nullable(),
});

/**
 * Public free cover letter generator — PRD §14: 1 per day per network, sign in to copy full text.
 * Uses deterministic server-side fact-locked builder (0 AI calls, honestly labelled). Full letter is
 * NEVER sent to the browser until a non-anonymous signed-in session exists.
 */
export async function POST(request: Request) {
  const requestId = getRequestId(request);
  try {
    if (!(await isFeatureEnabled('public_free_tools_enabled', true))) {
      throw new ApiError('FEATURE_DISABLED', 'Public free tools are temporarily paused by the operator.', 503);
    }
    const body = await parseJsonBody(request, schema, 40_000);
    const ip = getClientIp(request);

    const cap = await verifyTurnstileToken(body.turnstileToken ?? undefined, ip);
    if (cap.configured && !cap.ok) {
      throw new ApiError('CAPTCHA_FAILED', cap.message || 'Complete the security check and try again.', 403);
    }

    const c = createEmptyResumeContent('general');
    c.personal.fullName = body.fullName;
    c.personal.headline = body.roleTitle;
    const skillList = body.skills.split(/[,;\n•|]/).map((s) => s.trim()).filter((s) => s.length >= 2 && s.length <= 50).slice(0, 20);
    c.technicalSkills = skillList;

    const highlightBullets = body.highlights.split(/\n+/).map((s) => s.trim().replace(/^[-•*]\s*/, '')).filter((s) => s.length >= 10).slice(0, 6);
    if (highlightBullets.length > 0 || body.workRole || body.workCompany) {
      c.experience.push({
        id: crypto.randomUUID(),
        role: body.workRole || body.roleTitle,
        company: body.workCompany || body.company || '',
        location: '',
        startDate: '',
        endDate: '',
        current: false,
        bullets: highlightBullets.length > 0 ? highlightBullets : [`Gained hands-on experience relevant to ${body.roleTitle}.`],
      });
    }
    if (body.educationLine) {
      c.education.push({
        id: crypto.randomUUID(),
        degree: body.educationLine,
        institution: '',
        fieldOfStudy: '',
        location: '',
        startDate: '',
        endDate: '',
        grade: '',
        bullets: [],
      });
    }
    if (body.highlights) c.summary = body.highlights.replace(/\n+/g, ' ').slice(0, 600);

    const ledger = buildFactLedger(c);
    const built = buildFactLockedCoverLetter({ content: c, ledger, company: body.company, roleTitle: body.roleTitle, tone: body.tone });
    const words = wordCount(built.plainText);

    // Consume 1/day quota AFTER validation & build succeed so typos don't burn the daily allowance.
    const ipHash = sha256Hex(`ip:${ip}:${getServerEnv().rateLimitHashSalt}`);
    const { data: allowed } = await createAdminSupabaseClient().rpc('check_rate_limit', {
      p_key_hash: `public_cl_1day:${ipHash}`,
      p_limit: 1,
      p_window_seconds: 86400,
    });
    if (allowed === false) {
      throw new ApiError('DAILY_LIMIT_REACHED', 'You have already used today’s free cover letter on this network (1 per day). Sign in for the cover letter studio inside your account.', 429);
    }

    const current = await getCurrentUser();
    const signedIn = Boolean(current && !current.isAnonymous);
    const firstWords = signedIn ? '' : built.plainText.split(/\s+/).slice(0, 110).join(' ');

    return jsonOk({
      wordCount: words,
      aiUsed: false,
      creditsUsed: 0,
      modeLabel: 'Rule-based fact-locked draft built from the details you typed (0 AI credits, no external AI provider called).',
      captchaConfigured: cap.configured,
      captchaNote: cap.configured ? 'Protected by Cloudflare Turnstile.' : 'CAPTCHA not configured on this server (IP rate limit is active and enforced).',
      dailyLimitNote: signedIn ? 'Signed in — full text is shown above and can be copied. You can also create saved cover letters with PDF/DOCX export options in your account (based on your plan).' : 'Free tool: 1 letter per day per network. Full text can be viewed and copied after free sign-in.',
      signedIn,
      fullText: signedIn ? built.plainText : null,
      previewText: signedIn ? null : `${firstWords}…`,
      previewWordCount: signedIn ? words : firstWords.split(/\s+/).length,
      signInUrl: '/signup?next=/free-cover-letter-generator',
    });
  } catch (err) {
    return jsonError(err, requestId);
  }
}
