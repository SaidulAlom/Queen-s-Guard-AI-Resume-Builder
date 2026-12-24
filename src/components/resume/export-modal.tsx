'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Download, Lock, CheckCircle2, Loader2, ShieldAlert, FileText, Copy } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { ResumePreview } from '@/components/resume/resume-preview';
import { getTemplateBySlug } from '@/features/templates/catalog';
import type { ResumeContent, ResumeDesign } from '@/features/resume/schema';
import { findAllPlaceholders } from '@/features/resume/facts';
import { resumeContentToPlainText } from '@/features/resume/plain-text';
import { decideResumeExport, decideCoverLetterExport } from '@/lib/billing/entitlements';
import { cn } from '@/lib/utils';
import { apiFetch, ClientApiError } from '@/lib/client-api';

interface PlanPublic {
  id: string;
  code: string;
  name: string;
  kind: string;
  pricePaise: number;
  priceLabel: string;
  description: string;
  features: string[];
  resumeLimit: number | null;
  formats: string[];
  termsLine: string;
  renewalLabel: string;
}

export interface ExportStatusResponse {
  entitlements: {
    premiumPdf: boolean;
    docxDownload: boolean;
    premiumTemplates: boolean;
    tailoring: boolean;
    coverLetter: boolean;
  };
  plans: PlanPublic[];
  user?: { id: string; isAnonymous: boolean; emailVerified: boolean };
}

interface ExportSuccess {
  url: string;
  fileName: string;
  sizeBytes: number;
  renderMs: number;
  renderedWithTemplateName: string;
  renderedWithBasicLayout: boolean;
  expiresInSeconds: number;
}

export interface ExportControlsProps {
  kind?: 'resume' | 'cover_letter';
  resumeId?: string | null;
  coverLetterId?: string | null;
  title: string;
  content: ResumeContent;
  design: ResumeDesign;
  templateSlug: string;
  templateTier: 'free' | 'pro';
  templateActive?: boolean;
  paper: 'A4' | 'Letter';
  onPaperChange?: (paper: 'A4' | 'Letter') => void;
  /** Persist latest content to a cloud resume and return its id (or null if save failed). */
  ensureCloudResume?: () => Promise<string | null>;
  /** For local-only visitors with no session at all: create guest session + cloud resume. */
  allowAutoGuestSession?: boolean;
  compactPreview?: boolean;
  initialFormat?: 'pdf' | 'docx';
  extraNote?: string;
  /** When kind === 'cover_letter', show this real letter text in the preview instead of a resume sheet. */
  coverLetterPreviewText?: string;
}

export function ExportControls(props: ExportControlsProps) {
  const {
    kind = 'resume', resumeId, coverLetterId, title, content, design, templateSlug, templateTier,
    templateActive = true, paper, onPaperChange, ensureCloudResume, allowAutoGuestSession = false,
    compactPreview = false, initialFormat = 'pdf', extraNote, coverLetterPreviewText,
  } = props;

  const [format, setFormat] = useState<'pdf' | 'docx'>(initialFormat);
  const [paperLocal, setPaperLocal] = useState<'A4' | 'Letter'>(paper);
  const [useBasicLayout, setUseBasicLayout] = useState(false);
  const [attested, setAttested] = useState(false);
  const [status, setStatus] = useState<ExportStatusResponse | null>(null);
  const [loadingStatus, setLoadingStatus] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<ExportSuccess | null>(null);
  const [txtNotice, setTxtNotice] = useState<string | null>(null);

  const refreshStatus = useCallback(async () => {
    if (kind === 'cover_letter' ? !coverLetterId : !resumeId) {
      setStatus(null);
      return;
    }
    setLoadingStatus(true);
    try {
      const s = await apiFetch<ExportStatusResponse>(`/api/account/status${resumeId ? `?resumeId=${encodeURIComponent(resumeId)}` : ''}`);
      setStatus(s);
    } catch {
      setStatus(null);
    } finally {
      setLoadingStatus(false);
    }
  }, [resumeId, coverLetterId, kind]);

  useEffect(() => {
    if (kind === 'cover_letter' ? !coverLetterId : !resumeId) return;
    let active = true;
    apiFetch<ExportStatusResponse>(`/api/account/status${resumeId ? `?resumeId=${encodeURIComponent(resumeId)}` : ''}`)
      .then((s) => { if (active) setStatus(s); })
      .catch(() => { if (active) setStatus(null); })
      .finally(() => { if (active) setLoadingStatus(false); });
    return () => { active = false; };
  }, [resumeId, coverLetterId, kind]);

  const placeholders = kind === 'resume' ? findAllPlaceholders(content) : [];
  const ent = status?.entitlements ?? { premiumPdf: false, docxDownload: false, premiumTemplates: false, tailoring: false, coverLetter: false };

  const effectiveDecision = kind === 'cover_letter'
    ? decideCoverLetterExport(ent.coverLetter)
    : (() => {
        const basicPdf = useBasicLayout && format === 'pdf';
        return decideResumeExport({
          format,
          templateTier: basicPdf ? 'free' : templateTier,
          templateActive: basicPdf ? true : templateActive,
          entitlements: ent,
        });
      })();

  const activeTemplateDef = getTemplateBySlug(templateSlug) ?? getTemplateBySlug('ats-classic')!;
  const previewTemplate = (useBasicLayout && format === 'pdf' ? getTemplateBySlug('ats-classic') : activeTemplateDef) ?? activeTemplateDef;
  const previewDesign: ResumeDesign = useBasicLayout && format === 'pdf'
    ? { ...design, templateSlug: 'ats-classic', accentColor: '#111827', fontFamily: 'sans' }
    : { ...design, templateSlug: previewTemplate.slug };

  async function runExport() {
    setError(null);
    setSuccess(null);
    if (!attested) {
      setError('Please tick the accuracy confirmation box first.');
      return;
    }
    setBusy(true);
    try {
      let cloudId: string | null = resumeId ?? null;
      if (kind === 'resume') {
        if (!cloudId) {
          if (ensureCloudResume) {
            cloudId = await ensureCloudResume();
          } else if (allowAutoGuestSession) {
            await apiFetch('/api/session/guest', { method: 'POST' });
            const created = await apiFetch<{ resume: { id: string } }>('/api/resumes', {
              method: 'POST',
              body: JSON.stringify({ title, content, design: { ...design, templateSlug }, paper: paperLocal }),
            });
            cloudId = created.resume.id;
          }
        } else if (ensureCloudResume) {
          const savedId = await ensureCloudResume();
          if (savedId) cloudId = savedId;
        }
        if (!cloudId) {
          throw new ClientApiError('Save this resume to a free account (email or one-click guest) so we can generate and protect your file download.', 401, 'CLOUD_SAVE_REQUIRED');
        }
      }

      const res = await apiFetch<ExportSuccess>('/api/export', {
        method: 'POST',
        body: JSON.stringify({
          kind,
          ...(kind === 'resume' ? { resumeId: cloudId, latestContent: content } : { coverLetterId }),
          format,
          paper: paperLocal,
          attested: true,
          ...(useBasicLayout && format === 'pdf' ? { useBasicLayout: true } : {}),
        }),
      });
      setSuccess(res);
      // Trigger a real browser download of the generated file.
      const a = document.createElement('a');
      a.href = res.url;
      a.download = res.fileName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      void refreshStatus();
    } catch (err) {
      if (err instanceof ClientApiError && err.status === 401 && allowAutoGuestSession && kind === 'resume' && !resumeId) {
        setError('Start a free guest session or sign in so your file can be generated securely. Click below to continue.');
      } else {
        setError(err instanceof Error ? err.message : 'Export failed. Please try again.');
      }
      if (err instanceof ClientApiError && err.code === 'ATTESTATION_REQUIRED') {
        setError('Please confirm your details are accurate before downloading.');
      }
      void refreshStatus();
    } finally {
      setBusy(false);
    }
  }

  const paywallPlans = (status?.plans ?? []).filter((p) => p.kind !== 'free');

  return (
    <div className={`grid grid-cols-[minmax(0,1fr)] gap-6 ${compactPreview ? '' : 'lg:grid-cols-[minmax(0,360px)_1fr]'}`}>
      <div className={cn('hidden min-w-0 space-y-3 lg:block', compactPreview ? 'lg:hidden' : '')}>
        <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Live preview — real text document</p>
        <div className="overflow-hidden rounded-lg border border-slate-300 bg-slate-100 dark:border-slate-700 dark:bg-slate-800">
          {kind === 'cover_letter' ? (
            <div className="mx-auto w-full break-words bg-white p-4 text-left text-[11px] leading-relaxed text-slate-800 shadow-sm" style={{ minHeight: 420 }}>
              <pre className="whitespace-pre-wrap font-sans">{coverLetterPreviewText || 'Your saved cover letter will be rendered cleanly as selectable text in PDF or DOCX.'}</pre>
            </div>
          ) : (
            <ResumePreview
              content={content}
              design={previewDesign}
              template={previewTemplate}
              paper={paperLocal}
              className="max-h-[540px] overflow-y-auto"
            />
          )}
        </div>
        <p className="text-xs text-slate-500">Rendered PDF has selectable text — not an image. No template can be guaranteed to parse in every system.</p>
      </div>

      <div className="min-w-0 space-y-5">
        <div>
          <p className="text-sm font-semibold text-slate-900 dark:text-white">Format</p>
          <div className="mt-2 grid grid-cols-2 gap-3" role="radiogroup" aria-label="Export format">
            <label className={`flex min-h-14 cursor-pointer items-center gap-3 rounded-lg border-2 px-3 py-2 ${format === 'pdf' ? 'border-[#1D4ED8] bg-blue-50 dark:bg-blue-950/40' : 'border-slate-200 dark:border-slate-700'}`}>
              <input type="radio" name="export-format" value="pdf" checked={format === 'pdf'} onChange={() => { setFormat('pdf'); setSuccess(null); }} className="h-4 w-4 accent-blue-700" />
              <span className="flex-1">
                <span className="block text-sm font-semibold">PDF</span>
                <span className="block text-xs text-slate-600 dark:text-slate-300">{kind === 'cover_letter' ? (ent.coverLetter ? 'Cover letter PDF' : 'Needs plan access') : 'Free on free templates'}</span>
              </span>
            </label>
            <label className={`flex min-h-14 cursor-pointer items-center gap-3 rounded-lg border-2 px-3 py-2 ${format === 'docx' ? 'border-[#1D4ED8] bg-blue-50 dark:bg-blue-950/40' : 'border-slate-200 dark:border-slate-700'}`}>
              <input type="radio" name="export-format" value="docx" checked={format === 'docx'} onChange={() => { setFormat('docx'); setSuccess(null); }} className="h-4 w-4 accent-blue-700" />
              <span className="flex flex-1 items-center justify-between">
                <span>
                  <span className="block text-sm font-semibold">DOCX</span>
                  <span className="block text-xs text-slate-600 dark:text-slate-300">Editable Word file</span>
                </span>
                {!ent.docxDownload && kind === 'resume' ? <Lock className="h-4 w-4 text-[#B45309]" aria-label="Paid entitlement required" /> : null}
              </span>
            </label>
          </div>
        </div>

        <div>
          <p className="text-sm font-semibold text-slate-900 dark:text-white">Paper size</p>
          <div className="mt-2 flex gap-3" role="radiogroup" aria-label="Paper size">
            {(['A4', 'Letter'] as const).map((p) => (
              <label key={p} className={`flex min-h-11 cursor-pointer flex-1 items-center justify-center gap-2 rounded-lg border px-4 text-sm font-medium ${paperLocal === p ? 'border-[#1D4ED8] bg-blue-50 text-[#1D4ED8] dark:bg-blue-950/40 dark:text-blue-200' : 'border-slate-300 dark:border-slate-600'}`}>
                <input type="radio" name="export-paper" value={p} checked={paperLocal === p} onChange={() => { setPaperLocal(p); onPaperChange?.(p); setSuccess(null); }} className="h-4 w-4 accent-blue-700" />
                {p}
              </label>
            ))}
          </div>
          {onPaperChange ? null : <p className="mt-1 text-xs text-slate-500">Choose A4 (standard in India) or US Letter (US employers).</p>}
        </div>

        {kind === 'resume' && templateTier === 'pro' ? (
          <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-slate-200 p-3 text-xs leading-relaxed dark:border-slate-700">
            <input type="checkbox" checked={useBasicLayout} onChange={(e) => { setUseBasicLayout(e.target.checked); setSuccess(null); }} disabled={format !== 'pdf'} className="mt-0.5 h-4 w-4 accent-blue-700" />
            <span>
              <strong>Use a free basic layout (ATS Classic) for this PDF download.</strong>
              <span className="block text-slate-600 dark:text-slate-300">Your resume’s chosen Pro template is saved unchanged — this option renders a clean black-and-white basic PDF for free.</span>
            </span>
          </label>
        ) : null}

        {loadingStatus ? <p className="text-xs text-slate-500">Checking what your plan unlocks…</p> : null}

        {!effectiveDecision.allowed ? (
          <div className="rounded-lg border border-blue-200 bg-blue-50/60 p-4 dark:border-blue-900 dark:bg-blue-950/30">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
              <Lock className="h-4 w-4 text-[#1D4ED8]" />
              {kind === 'cover_letter' ? 'Unlock cover letter downloads' : format === 'docx' ? 'Unlock DOCX downloads' : 'Unlock Pro template PDFs'}
            </div>
            <p className="mt-2 text-xs leading-relaxed text-slate-700 dark:text-slate-300">
              {decideReasonText(kind, format, tplIsProLocked(kind, format, templateTier, useBasicLayout, ent))}
            </p>
            <p className="mt-2 text-xs font-medium text-slate-800 dark:text-slate-100">Exactly what you unlock with our active plans (prices from our live plans table):</p>
            <div className="mt-3 space-y-2.5">
              {paywallPlans.map((p) => (
                <div key={p.id} className="rounded-md border border-slate-200 bg-white p-3 text-xs dark:border-slate-700 dark:bg-slate-900">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <span className="font-semibold text-slate-900 dark:text-white">{p.name}</span>
                    <span className="text-base font-bold text-[#1D4ED8]">{p.priceLabel}</span>
                  </div>
                  <ul className="mt-1.5 space-y-0.5 text-slate-600 dark:text-slate-300">
                    {p.features.slice(0, 5).map((f, i) => <li key={i}>• {f}</li>)}
                  </ul>
                  <p className="mt-2 font-medium text-slate-700 dark:text-slate-200">{p.termsLine}</p>
                </div>
              ))}
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button asChild size="md" className="min-h-11">
                <Link href={`/pricing${resumeId && kind === 'resume' ? `?resumeId=${encodeURIComponent(resumeId)}` : ''}`}>
                  See pricing &amp; unlock <span aria-hidden="true">→</span>
                </Link>
              </Button>
              {kind === 'resume' && templateTier === 'pro' && format === 'pdf' && !useBasicLayout ? (
                <Button type="button" variant="outline" size="md" className="min-h-11" onClick={() => setUseBasicLayout(true)}>
                  Use free basic PDF instead
                </Button>
              ) : null}
            </div>
          </div>
        ) : null}

        {extraNote ? <p className="text-xs text-slate-600 dark:text-slate-300">{extraNote}</p> : null}

        {placeholders.length > 0 ? (
          <Alert variant="warning" title={`Export paused: ${placeholders.length} placeholder marker${placeholders.length > 1 ? 's' : ''} left`}>
            <p>Replace placeholders like <code>[add number]</code> with real numbers from your experience (or remove them) before exporting:</p>
            <ul className="mt-1 list-disc pl-5 text-xs">{placeholders.slice(0, 5).map((p) => <li key={p}>{p}</li>)}</ul>
          </Alert>
        ) : null}

        <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 dark:border-slate-700 dark:bg-slate-800/60">
          <label className="flex cursor-pointer items-start gap-3 text-sm leading-relaxed text-slate-900 dark:text-white">
            <input type="checkbox" checked={attested} onChange={(e) => setAttested(e.target.checked)} className="mt-1 h-5 w-5 accent-blue-700" />
            <span><strong>Accuracy confirmation:</strong> I have checked this document and confirm that employers, titles, dates, degrees, skills and results are true to my real experience.</span>
          </label>
        </div>

        {error ? <Alert variant="danger" title="Download needs attention"><p>{error}</p>{error.includes('free guest session') && allowAutoGuestSession ? <Button type="button" size="sm" className="mt-2 min-h-11" disabled={busy} onClick={runExport}>Start guest session &amp; download</Button> : null}</Alert> : null}
        {success ? (
          <Alert variant="success" title="Your file is ready">
            <p className="flex items-center gap-2"><CheckCircle2 className="h-4 w-4" /> {success.fileName} ({Math.max(1, Math.round(success.sizeBytes / 1024))} KB · generated in {(success.renderMs / 1000).toFixed(1)}s)</p>
            <p className="mt-1 text-xs">Style used: {success.renderedWithTemplateName}. Download link works for 10 minutes.</p>
            <div className="mt-3">
              <Button asChild size="sm" variant="outline" className="min-h-11">
                <a href={success.url} download={success.fileName}><Download className="h-4 w-4" /> Download again</a>
              </Button>
            </div>
          </Alert>
        ) : null}

        <div className="flex flex-wrap items-center gap-3">
          <Button
            type="button"
            size="lg"
            className="min-h-12"
            disabled={busy || !effectiveDecision.allowed || placeholders.length > 0 || !attested}
            onClick={runExport}
          >
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
            {busy ? 'Building your real file…' : `Download ${format.toUpperCase()}`}
          </Button>
          {!attested ? <span className="text-xs text-slate-500">Tick accuracy confirmation to enable download.</span> : null}
          {kind === 'cover_letter' && !resumeId ? <Badge variant="neutral">PDF/DOCX gated by cover letter access</Badge> : null}
        </div>
        <p className="flex items-start gap-1.5 text-xs text-slate-500">
          <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>Entitlements are checked again on our server at download time — browser buttons can never grant paid access.</span>
        </p>

        {kind === 'resume' ? (
          <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-700 dark:bg-slate-800/40">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="flex items-center gap-1.5 text-sm font-semibold text-slate-900 dark:text-white">
                  <FileText className="h-4 w-4 text-[#1D4ED8]" />
                  Plain text (.txt) — free
                </p>
                <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">
                  Clean copy-paste format for strict ATS portals &amp; online job forms. No account required.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="min-h-10"
                  disabled={placeholders.length > 0 || !attested}
                  onClick={() => {
                    const txt = resumeContentToPlainText(content);
                    const safeName = (title || content.personal.fullName || 'resume')
                      .toLowerCase()
                      .replace(/[^a-z0-9]+/g, '-')
                      .replace(/^-|-$/g, '') || 'resume';
                    const blob = new Blob([txt], { type: 'text/plain;charset=utf-8' });
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement('a');
                    a.href = url;
                    a.download = `${safeName}.txt`;
                    document.body.appendChild(a);
                    a.click();
                    a.remove();
                    setTimeout(() => URL.revokeObjectURL(url), 1000);
                    setTxtNotice(`Downloaded ${safeName}.txt`);
                  }}
                >
                  <Download className="h-3.5 w-3.5" /> Download .txt
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="min-h-10"
                  disabled={placeholders.length > 0 || !attested}
                  onClick={async () => {
                    const txt = resumeContentToPlainText(content);
                    try {
                      await navigator.clipboard.writeText(txt);
                      setTxtNotice('Plain text copied to clipboard!');
                    } catch {
                      setTxtNotice('Could not access clipboard — use Download .txt instead.');
                    }
                  }}
                >
                  <Copy className="h-3.5 w-3.5" /> Copy text
                </Button>
              </div>
            </div>
            {txtNotice ? <p className="mt-2 text-xs font-medium text-[#15803D]">{txtNotice}</p> : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}

function tplIsProLocked(kind: 'resume' | 'cover_letter', format: 'pdf' | 'docx', tier: 'free' | 'pro', basic: boolean, ent: { premiumPdf: boolean; docxDownload: boolean; premiumTemplates: boolean }): boolean {
  if (kind === 'cover_letter') return false;
  return tier === 'pro' && !basic && !ent.premiumTemplates;
}

function decideReasonText(kind: 'resume' | 'cover_letter', format: 'pdf' | 'docx', proLocked: boolean): string {
  if (kind === 'cover_letter') return 'Cover letter PDF and DOCX files are included in paid bundles that list cover letter downloads. Your letter text is always free to read, edit and keep.';
  if (format === 'docx') return 'Editable Word (.docx) files are part of our paid unlock or Pro plans. Every free template also downloads as a free PDF with selectable text.';
  if (proLocked) return 'Pro templates are included with a paid resume unlock or Pro plan — or tick “Use a free basic layout” to download your PDF with a clean free template.';
  return 'This export format needs an active entitlement.';
}

export function ExportModal(props: ExportControlsProps & { open: boolean; onOpenChange: (open: boolean) => void }) {
  const { open, onOpenChange, ...rest } = props;
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title={`Export ${rest.kind === 'cover_letter' ? 'cover letter' : 'resume'}`}
        description="Preview your file, choose A4 or Letter and PDF or DOCX. We show exactly what your plan unlocks — no surprise charges."
        className="max-w-5xl"
      >
        {open ? <ExportControls {...rest} /> : null}
      </DialogContent>
    </Dialog>
  );
}

