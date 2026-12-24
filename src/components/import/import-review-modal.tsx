'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Upload, Loader2, Trash2, FileText, CheckCircle2 } from 'lucide-react';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Alert } from '@/components/ui/alert';
import { ResumePreview } from '@/components/resume/resume-preview';
import { createDefaultDesign, getTemplateBySlug } from '@/features/templates/catalog';
import type { ResumeContent } from '@/features/resume/schema';
import { mergeImportedContent } from '@/features/resume/merge-content';
import { apiFetch, ClientApiError } from '@/lib/client-api';

interface ImportUploadResp {
  importId: string;
  fileName: string;
  pages: number;
  expiresAt: string;
  retentionNote: string;
}

interface ImportExtractResp {
  importId: string;
  draft: ResumeContent;
  summaryOfFindings: string[];
  sourceText: string;
  pages: number;
  expiresAt: string;
  aiUsed: boolean;
  creditsUsed: number;
}

export function ImportReviewModal({
  open,
  onOpenChange,
  currentContent,
  onApplyToCurrent,
  onCreateNewFromImport,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  currentContent?: ResumeContent | null;
  onApplyToCurrent?: (merged: ResumeContent) => void;
  onCreateNewFromImport?: (draft: ResumeContent) => void;
}) {
  const [step, setStep] = useState<'pick' | 'extracting' | 'review' | 'done'>('pick');
  const [file, setFile] = useState<File | null>(null);
  const [uploadInfo, setUploadInfo] = useState<ImportUploadResp | null>(null);
  const [extracted, setExtracted] = useState<ImportExtractResp | null>(null);
  const [mergeMode, setMergeMode] = useState<'merge' | 'replace'>('merge');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function ensureSession(): Promise<void> {
    try {
      await apiFetch('/api/session/guest', { method: 'POST' });
    } catch {
      // If already signed in, guest route returns current user — safe.
    }
  }

  async function doUpload() {
    if (!file) {
      setError('Choose a .pdf or .docx file first.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      // Ensure we have at least a guest session (cookies on server) so private files are owned by this visitor.
      await ensureSession();
      const fd = new FormData();
      fd.append('file', file);
      const up = await apiFetch<ImportUploadResp>('/api/imports', { method: 'POST', body: fd });
      setUploadInfo(up);
      setStep('extracting');
      const ex = await apiFetch<ImportExtractResp>(`/api/imports/${up.importId}/extract`, {
        method: 'POST',
        body: JSON.stringify({ useAi: false }),
      });
      setExtracted(ex);
      setStep('review');
    } catch (err) {
      setError(err instanceof ClientApiError || err instanceof Error ? err.message : 'Upload failed. Please try a different file.');
      setStep('pick');
    } finally {
      setBusy(false);
    }
  }

  async function deleteNow(closeAfter: boolean) {
    if (uploadInfo) {
      await apiFetch(`/api/imports/${uploadInfo.importId}`, { method: 'DELETE' }).catch(() => undefined);
    }
    setUploadInfo(null);
    setExtracted(null);
    setFile(null);
    setStep('pick');
    if (closeAfter) onOpenChange(false);
  }

  const previewTemplate = getTemplateBySlug('ats-classic')!;
  const previewDesign = createDefaultDesign('ats-classic');

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title="Import an existing resume"
        description="Upload a PDF or Word file (up to 5 MB, up to 10 pages). We map your details for side-by-side review — nothing touches your resume until you approve."
        className="max-w-5xl"
      >
        {error ? <Alert variant="danger" title="Couldn’t use that file" className="mb-4">{error}</Alert> : null}

        {step === 'pick' || step === 'extracting' ? (
          <div className="space-y-4">
            <div className="rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 p-6 text-center dark:border-slate-700 dark:bg-slate-800/50">
              <Upload className="mx-auto h-10 w-10 text-[#1D4ED8]" />
              <p className="mt-2 text-sm font-medium text-slate-900 dark:text-white">Choose your .pdf or .docx resume</p>
              <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">Maximum 5 MB and 10 pages. Must have selectable text (not scanned photos of pages). No data is sent to an AI provider for standard import.</p>
              <label htmlFor="import-file-input" className="mt-4 inline-flex min-h-11 cursor-pointer items-center justify-center rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium text-slate-800 shadow-sm hover:bg-slate-50 dark:border-slate-600 dark:bg-slate-900 dark:text-white">
                Browse PDF or DOCX
              </label>
              <input
                id="import-file-input"
                type="file"
                accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                className="sr-only"
                onChange={(e) => setFile(e.target.files?.[0] ?? null)}
              />
              {file ? (
                <p className="mt-3 flex items-center justify-center gap-2 text-sm font-medium text-slate-800 dark:text-slate-100">
                  <FileText className="h-4 w-4 text-[#15803D]" /> {file.name} ({Math.round(file.size / 1024)} KB)
                </p>
              ) : null}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-slate-500">Private storage · Auto-deleted after 24 hours (or delete immediately after review). Starting without an email is fine.</p>
              <Button type="button" size="lg" className="min-h-12" disabled={!file || busy} onClick={doUpload}>
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
                {busy ? 'Reading your file…' : 'Upload & map for review'}
              </Button>
            </div>
          </div>
        ) : null}

        {step === 'review' && extracted ? (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-emerald-50 p-3 text-xs text-emerald-950 dark:bg-emerald-950/40 dark:text-emerald-100">
              <span>
                <strong>{uploadInfo?.fileName}</strong> mapped ({extracted.pages} page{extracted.pages === 1 ? '' : 's'}) · <strong>{extracted.aiUsed ? 'AI-assisted mapping' : 'On-server field mapping (0 AI credits used)'}</strong>
              </span>
              <Button type="button" variant="ghost" size="sm" className="min-h-9 text-xs" onClick={() => deleteNow(false)}>
                <Trash2 className="h-3.5 w-3.5" /> Delete uploaded file now
              </Button>
            </div>

            <div className="grid gap-4 lg:grid-cols-2">
              <div className="rounded-lg border border-slate-200 p-3 dark:border-slate-700">
                <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Original text extracted from your file</p>
                <pre className="max-h-80 overflow-auto whitespace-pre-wrap break-words rounded bg-slate-50 p-3 font-mono text-xs leading-relaxed text-slate-700 dark:bg-slate-950 dark:text-slate-200">{extracted.sourceText || '(No text preview)'}</pre>
              </div>
              <div className="rounded-lg border border-slate-200 p-3 dark:border-slate-700">
                <p className="mb-2 flex items-center justify-between text-xs font-semibold uppercase tracking-wide text-slate-500">
                  <span>Mapped resume preview</span>
                  <span className="font-normal normal-case">
                    {extracted.draft.experience.length} jobs · {extracted.draft.education.length} education · {extracted.draft.projects.length} projects · {extracted.draft.technicalSkills.length} skills
                  </span>
                </p>
                <div className="overflow-hidden rounded bg-slate-100 dark:bg-slate-800">
                  <ResumePreview content={extracted.draft} design={previewDesign} template={previewTemplate} className="max-h-80 overflow-y-auto" />
                </div>
              </div>
            </div>

            <div className="rounded-md border border-amber-200 bg-amber-50 p-3 text-xs text-amber-950 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-100">
              <p className="font-semibold">What we found &amp; where to double-check:</p>
              <ul className="mt-1 list-disc space-y-0.5 pl-5">
                {extracted.summaryOfFindings.map((s, i) => <li key={i}>{s}</li>)}
              </ul>
            </div>

            {currentContent && onApplyToCurrent ? (
              <div className="rounded-lg border border-slate-200 p-3 text-xs dark:border-slate-700">
                <p className="mb-2 font-semibold text-slate-900 dark:text-white">How should we add this to your open resume?</p>
                <div className="flex flex-col gap-2 sm:flex-row sm:gap-5">
                  <label className="flex min-h-11 cursor-pointer items-start gap-2">
                    <input type="radio" name="merge-mode" checked={mergeMode === 'merge'} onChange={() => setMergeMode('merge')} className="mt-0.5 accent-blue-700" />
                    <span><strong>Merge safely (recommended)</strong><br />Keeps your typed contact info &amp; summary, adds imported entries and new skills alongside.</span>
                  </label>
                  <label className="flex min-h-11 cursor-pointer items-start gap-2">
                    <input type="radio" name="merge-mode" checked={mergeMode === 'replace'} onChange={() => setMergeMode('replace')} className="mt-0.5 accent-blue-700" />
                    <span><strong>Replace draft content</strong><br />Replaces the current editor content with the mapped draft (Undo still brings your old version back!).</span>
                  </label>
                </div>
              </div>
            ) : null}

            <div className="flex flex-wrap items-center justify-between gap-3">
              <Button type="button" variant="outline" className="min-h-11" onClick={() => { setStep('pick'); setFile(null); }}>
                Upload a different file
              </Button>
              <div className="flex flex-wrap gap-2">
                {currentContent && onApplyToCurrent ? (
                  <Button
                    type="button"
                    size="md"
                    className="min-h-11"
                    onClick={() => {
                      onApplyToCurrent(mergeMode === 'merge' ? mergeImportedContent(currentContent, extracted.draft) : extracted.draft);
                      void deleteNow(false);
                      setStep('done');
                      onOpenChange(false);
                    }}
                  >
                    <CheckCircle2 className="h-4 w-4" /> I reviewed it — apply to my resume
                  </Button>
                ) : null}
                {onCreateNewFromImport ? (
                  <Button
                    type="button"
                    size="md"
                    variant={currentContent ? 'outline' : 'default'}
                    className="min-h-11"
                    onClick={() => {
                      onCreateNewFromImport(extracted.draft);
                      setStep('done');
                      onOpenChange(false);
                    }}
                  >
                    Create a new resume from this draft
                  </Button>
                ) : null}
              </div>
            </div>
          </div>
        ) : null}

        <p className="mt-5 text-xs text-slate-500">Prefer starting fresh? <Link href="/app?flow=fresher" className="text-[#1D4ED8] underline">Open a guided fresher resume</Link> instead.</p>
      </DialogContent>
    </Dialog>
  );
}
