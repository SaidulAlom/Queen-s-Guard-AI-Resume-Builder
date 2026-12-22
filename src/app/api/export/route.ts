import { z } from 'zod';
import crypto from 'node:crypto';
import { requireUser } from '@/lib/auth';
import { ApiError, getRequestId, jsonError, jsonOk, parseJsonBody } from '@/lib/api';
import { createAdminSupabaseClient, createServerSupabaseClient } from '@/lib/supabase/server';
import { resumeContentSchema, parseResumeDesign, createEmptyResumeContent } from '@/features/resume/schema';
import { findAllPlaceholders } from '@/features/resume/facts';
import { createDefaultDesign, getTemplateBySlug } from '@/features/templates/catalog';
import { decideResumeExport, decideCoverLetterExport } from '@/lib/billing/entitlements';
import { buildResumePdf } from '@/lib/export/resume-pdf';
import { buildResumeDocx } from '@/lib/export/resume-docx';
import { buildCoverLetterPdf, buildCoverLetterDocx } from '@/lib/export/cover-letter';
import { coverLetterContentSchema, parseCoverLetterPlainText, type CoverLetterContent } from '@/lib/export/shared';
import { getStorageAdapter } from '@/lib/storage/adapter';
import { getTemplatesFromDb } from '@/lib/settings';
import { userEntitlementFlags, loadActivePlanSummaries, fetchOwnResumeRow } from '@/lib/server-resumes';
import { dbTemplateToDefinition } from '@/lib/db-map';

export const dynamic = 'force-dynamic';

const exportSchema = z.object({
  kind: z.enum(['resume', 'cover_letter']).default('resume'),
  resumeId: z.string().uuid().optional(),
  coverLetterId: z.string().uuid().optional(),
  format: z.enum(['pdf', 'docx']),
  paper: z.enum(['A4', 'Letter']).default('A4'),
  attested: z.boolean(),
  useBasicLayout: z.boolean().optional(),
  // Optional latest content from editor so export never renders stale content.
  latestContent: resumeContentSchema.optional(),
}).refine((v) => (v.kind === 'cover_letter' ? Boolean(v.coverLetterId) : Boolean(v.resumeId)), {
  message: 'Provide resumeId or coverLetterId matching kind.',
});

function safeFileBase(name: string, fallback: string): string {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 50);
  return base || fallback;
}

function parseLetterRecord(raw: string, fallbackName: string): CoverLetterContent {
  try {
    const parsed = JSON.parse(raw);
    const ok = coverLetterContentSchema.safeParse(parsed);
    if (ok.success) return ok.data;
  } catch {
    // plain text stored
  }
  return parseCoverLetterPlainText(raw, fallbackName);
}

function letterHasPlaceholder(c: CoverLetterContent): boolean {
  const all = [c.salutation, ...c.paragraphs, c.closing, c.signature].join(' ');
  return /\[(?:add|insert|tbd|todo|fill|your metric)[^\]]*\]/i.test(all);
}

export async function POST(request: Request) {
  const requestId = getRequestId(request);
  const startedAt = Date.now();
  try {
    const user = await requireUser({ allowAnonymous: true });
    const body = await parseJsonBody(request, exportSchema);
    if (body.attested !== true) {
      throw new ApiError('ATTESTATION_REQUIRED', 'Please tick the accuracy confirmation box before downloading. Only you can confirm your details are true.', 422);
    }

    const sb = await createServerSupabaseClient();
    const admin = createAdminSupabaseClient();
    const storage = getStorageAdapter();
    const [plans, ent] = await Promise.all([loadActivePlanSummaries(), userEntitlementFlags(user.id, body.resumeId ?? null)]);

    let buffer: Buffer;
    let templateSlug = 'ats-classic';
    let renderedWithTemplateName = '';
    let renderedWithBasicLayout = false;
    let usedPaidFeature = false;
    let linkedResumeId: string | null = body.resumeId ?? null;
    let fileName = '';
    let titleForDoc = '';
    let contentType = '';

    if (body.kind === 'cover_letter') {
      const { data: cl, error } = await sb
        .from('cover_letters')
        .select('id, title, company, role_title, content, resume_id')
        .eq('id', body.coverLetterId!)
        .eq('user_id', user.id)
        .maybeSingle();
      if (error) throw error;
      if (!cl) throw new ApiError('COVER_LETTER_NOT_FOUND', 'We could not find that cover letter in your account.', 404);
      const letter = parseLetterRecord(cl.content, '');
      if (letterHasPlaceholder(letter)) {
        throw new ApiError('PLACEHOLDERS_REMAIN', 'Your cover letter still has placeholder text like [add number]. Replace it with real details or delete it first.', 422);
      }
      const coverDecision = decideCoverLetterExport(ent.coverLetter);
      if (!coverDecision.allowed) {
        throw new ApiError(coverDecision.code ?? 'DOCX_LOCKED', coverDecision.reason ?? 'Cover letter export needs an active entitlement.', 402, { plans, entitlements: ent });
      }
      usedPaidFeature = true;

      let sender = { name: letter.signature, email: '', phone: '', location: '' };
      if (cl.resume_id) {
        const ownRow = await fetchOwnResumeRow(sb, user.id, cl.resume_id);
        if (ownRow) {
          const rc = ownRow.content as { personal?: { fullName?: string; email?: string; phone?: string; location?: string } };
          sender = {
            name: rc.personal?.fullName || sender.name,
            email: rc.personal?.email || '',
            phone: rc.personal?.phone || '',
            location: rc.personal?.location || '',
          };
        }
      }
      linkedResumeId = cl.resume_id;
      const recipientBlock = [cl.company ? `Hiring Team, ${cl.company}` : 'Hiring Team', cl.role_title ? `Re: ${cl.role_title}` : ''].filter(Boolean).join('\n');
      const input = {
        title: cl.title || `Cover letter — ${cl.company || cl.role_title || 'application'}`.slice(0, 120),
        content: letter,
        paper: body.paper,
        sender,
        dateLabel: new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Kolkata' }).format(new Date()),
        ...(recipientBlock ? { recipientBlock } : {}),
      };
      titleForDoc = input.title;
      templateSlug = 'cover-letter';
      renderedWithTemplateName = 'Clean professional cover letter';
      buffer = body.format === 'pdf' ? await buildCoverLetterPdf(input) : await buildCoverLetterDocx(input);
      contentType = body.format === 'pdf' ? 'application/pdf' : 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
      fileName = `${safeFileBase(cl.role_title || 'cover-letter', 'cover-letter')}${cl.company ? '-' + safeFileBase(cl.company, '') : ''}.${body.format}`.replace(/\.pdf$/i, '.pdf');
    } else {
      const ownRow = await fetchOwnResumeRow(sb, user.id, body.resumeId!);
      if (!ownRow) throw new ApiError('RESUME_NOT_FOUND', 'We could not find that resume in your account.', 404);
      const dbTemplates = await getTemplatesFromDb(true);
      const design = parseResumeDesign(ownRow.design);
      const preferredSlug = design.templateSlug || '';
      const tplRow = dbTemplates.find((t) => t.slug === preferredSlug) ?? dbTemplates.find((t) => t.id === ownRow.template_id);
      const tplSlug = tplRow?.slug || 'ats-classic';
      const tplActive = tplRow ? Boolean(tplRow.active) : false;
      const tplTier: 'free' | 'pro' = tplRow?.tier === 'pro' ? 'pro' : 'free';
      const content = body.latestContent ? body.latestContent : (ownRow.content as ReturnType<typeof createEmptyResumeContent>);

      const placeholders = findAllPlaceholders(content);
      if (placeholders.length > 0) {
        throw new ApiError('PLACEHOLDERS_REMAIN', 'Export is paused while placeholder markers remain. Replace items like [add number] with real numbers or remove them.', 422, { paths: placeholders });
      }

      const isBasicFallback = Boolean(body.useBasicLayout) && body.format === 'pdf';
      const decision = decideResumeExport({
        format: body.format,
        templateTier: isBasicFallback ? 'free' : tplTier,
        templateActive: isBasicFallback ? true : tplActive,
        entitlements: { premiumPdf: ent.premiumPdf, docxDownload: ent.docxDownload, premiumTemplates: ent.premiumTemplates },
      });
      if (!decision.allowed) {
        throw new ApiError(
          decision.code ?? 'PRO_PDF_REQUIRED',
          decision.reason ?? 'This download option is part of a paid unlock. See exact details below or pick a free basic PDF.',
          402,
          { plans, entitlements: ent, freeBasicAvailable: true },
        );
      }

      const useSlug = isBasicFallback ? 'ats-classic' : tplSlug;
      const tplDbDef = dbTemplates.find((t) => t.slug === useSlug);
      const template = tplDbDef && tplDbDef.active
        ? dbTemplateToDefinition(tplDbDef)
        : (getTemplateBySlug(useSlug) ?? getTemplateBySlug('ats-classic')!);
      const finalDesign = isBasicFallback
        ? { ...createDefaultDesign('ats-classic'), accentColor: '#111827', fontFamily: 'sans' as const }
        : design.templateSlug === tplSlug
          ? design
          : { ...design, templateSlug: tplSlug };

      templateSlug = template.slug;
      renderedWithTemplateName = isBasicFallback ? 'ATS Classic — basic single-column layout' : `${template.name} (${template.tier === 'pro' ? 'Pro' : 'Free'})`;
      renderedWithBasicLayout = isBasicFallback;
      usedPaidFeature = !isBasicFallback && (decision.paidStyle || body.format === 'docx');
      titleForDoc = ownRow.title || content.personal.fullName || 'Resume';
      buffer = body.format === 'pdf'
        ? await buildResumePdf({ title: titleForDoc, content, design: finalDesign, template, paper: body.paper })
        : await buildResumeDocx({ title: titleForDoc, content, design: finalDesign, template, paper: body.paper });
      contentType = body.format === 'pdf' ? 'application/pdf' : 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
      const ownerName = content.personal.fullName || ownRow.title || 'resume';
      fileName = `${safeFileBase(ownerName, 'resume')}-resume-${useSlug}.${body.format}`;
    }

    const renderMs = Date.now() - startedAt;
    const storagePath = `${user.id}/${linkedResumeId ?? body.coverLetterId ?? 'misc'}/${Date.now()}-${crypto.randomBytes(6).toString('hex')}.${body.format}`;
    const stored = await storage.put({ bucket: 'exports', path: storagePath, data: buffer, contentType });
    const sha = crypto.createHash('sha256').update(buffer).digest('hex');
    const now = new Date();
    const expiresAt = new Date(now.getTime() + 7 * 86400_000).toISOString();

    const { data: expRow, error: insErr } = await admin
      .from('resume_exports')
      .insert({
        user_id: user.id,
        resume_id: body.kind === 'cover_letter' ? null : linkedResumeId,
        cover_letter_id: body.kind === 'cover_letter' ? (body.coverLetterId ?? null) : null,
        format: body.format,
        paper: body.paper,
        template_slug: templateSlug,
        storage_bucket: stored.bucket,
        storage_path: stored.path,
        file_name: fileName,
        size_bytes: buffer.byteLength,
        content_sha256: sha,
        attested: true,
        attested_at: now.toISOString(),
        expires_at: expiresAt,
      })
      .select('id')
      .single();
    if (insErr) throw insErr;

    if (body.kind === 'resume' && linkedResumeId && usedPaidFeature) {
      await admin.rpc('record_paid_resume_download', { p_user_id: user.id, p_resume_id: linkedResumeId });
    }
    if (usedPaidFeature) {
      // Link download to the exact paid order(s) that granted the feature used, so refund eligibility is accurate.
      try {
        const entQ = admin.from('entitlements').select('source_id, resume_id, expires_at, feature, source_type')
          .eq('user_id', user.id).is('revoked_at', null).eq('source_type', 'order');
        const { data: entRows } = await entQ;
        const relevantFeatures = body.kind === 'cover_letter'
          ? new Set(['cover_letter'])
          : new Set(['docx_download', 'premium_templates', 'premium_pdf']);
        const sourceOrderIds = [...new Set((entRows ?? [])
          .filter((e) => relevantFeatures.has(String(e.feature)))
          .filter((e) => body.kind !== 'resume' || !e.resume_id || String(e.resume_id) === String(linkedResumeId))
          .filter((e) => !e.expires_at || Date.parse(String(e.expires_at)) > now.getTime())
          .map((e) => String(e.source_id))
          .filter((s) => z.string().uuid().safeParse(s).success))];
        if (sourceOrderIds.length > 0) {
          await admin.from('orders').update({ downloaded_at: now.toISOString(), updated_at: now.toISOString() })
            .in('id', sourceOrderIds).eq('user_id', user.id).eq('status', 'paid').is('downloaded_at', null);
        }
      } catch { /* never block a legitimate download due to bookkeeping */ }
    }

    const signed = await storage.signedUrl(stored.bucket, stored.path, 600, fileName);
    return jsonOk({
      exportId: expRow.id,
      url: signed,
      fileName,
      format: body.format,
      paper: body.paper,
      sizeBytes: buffer.byteLength,
      renderMs,
      expiresInSeconds: 600,
      renderedWithTemplateSlug: templateSlug,
      renderedWithTemplateName,
      renderedWithBasicLayout,
      entitlements: ent,
      plans,
      title: titleForDoc,
    });
  } catch (err) {
    return jsonError(err, requestId);
  }
}

