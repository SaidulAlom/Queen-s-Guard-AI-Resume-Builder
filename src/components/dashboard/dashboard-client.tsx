'use client';

import { useEffect, useState, useCallback } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { FilePlus2, Upload, Copy, Trash2, Loader2, FileText, Sparkles, RotateCcw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Alert } from '@/components/ui/alert';
import { EmptyState } from '@/components/ui/empty-state';
import { Progress } from '@/components/ui/progress';
import { apiFetch, ClientApiError, newIdempotencyKey } from '@/lib/client-api';
import { listLocalDrafts, type LocalDraft } from '@/features/resume/local-store';
import type { ResumeWithMeta } from '@/features/templates/types';
import type { ActiveTemplateInfo } from '@/components/builder/design-panel';
import type { ResumeContent, ResumeFlow } from '@/features/resume/schema';
import { ImportReviewModal } from '@/components/import/import-review-modal';
import { GuestUpgradeCard } from '@/components/auth/guest-upgrade';
import { formatDate, formatDateTime } from '@/lib/utils';

interface UserInfo {
  id: string;
  isAnonymous: boolean;
  email: string | null;
  emailVerified: boolean;
  name: string;
}

interface AccountStatusLite {
  credits: { light: number; deep: number; lightGrantedTotal: number };
  entitlements: { premiumPdf: boolean; docxDownload: boolean; tailoring: boolean; coverLetter: boolean; premiumTemplates: boolean };
  resumeCount: number;
}

export function DashboardClient({
  initialResumes, initialDeleted, templates, user, openImportInitially = false, initialFlow = 'general',
}: {
  initialResumes: ResumeWithMeta[];
  initialDeleted: Array<{ id: string; title: string; deletedAt: string }>;
  templates: ActiveTemplateInfo[];
  user: UserInfo | null;
  openImportInitially?: boolean;
  initialFlow?: ResumeFlow;
}) {
  const router = useRouter();
  const [resumes, setResumes] = useState(initialResumes);
  const [deleted, setDeleted] = useState(initialDeleted);
  const [importOpen, setImportOpen] = useState(openImportInitially);
  const [localDrafts, setLocalDrafts] = useState<LocalDraft[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [creatingSlug, setCreatingSlug] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [status, setStatus] = useState<AccountStatusLite | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<ResumeWithMeta | null>(null);

  useEffect(() => {
    let active = true;
    listLocalDrafts().then((d) => { if (active) setLocalDrafts(d); }).catch(() => undefined);
    apiFetch<AccountStatusLite>('/api/account/status').then((s) => { if (active) setStatus(s); }).catch(() => undefined);
    return () => { active = false; };
  }, []);

  const refresh = useCallback(async () => {
    try {
      const r = await apiFetch<{ resumes: ResumeWithMeta[] }>('/api/resumes');
      setResumes(r.resumes);
    } catch { /* offline or not signed in */ }
    apiFetch<AccountStatusLite>('/api/account/status').then(setStatus).catch(() => undefined);
  }, []);

  async function createFromTemplate(slug: string, flow: ResumeFlow = initialFlow, importedContent?: ResumeContent) {
    setError(null);
    setNotice(null);
    setCreatingSlug(slug);
    try {
      let created: { resume: ResumeWithMeta };
      try {
        created = await apiFetch<{ resume: ResumeWithMeta }>('/api/resumes', {
          method: 'POST',
          headers: { 'Idempotency-Key': newIdempotencyKey() },
          body: JSON.stringify({
            title: importedContent?.personal.fullName ? `${importedContent.personal.fullName} — resume` : `${templates.find((t) => t.slug === slug)?.name || 'Resume'} (${flowLabel(flow)})`,
            templateSlug: slug,
            flow,
            ...(importedContent ? { content: importedContent } : {}),
          }),
        });
      } catch (err) {
        if (err instanceof ClientApiError && (err.status === 401 || err.code === 'UNAUTHENTICATED')) {
          await apiFetch('/api/session/guest', { method: 'POST' });
          created = await apiFetch<{ resume: ResumeWithMeta }>('/api/resumes', {
            method: 'POST',
            headers: { 'Idempotency-Key': newIdempotencyKey() },
            body: JSON.stringify({
              title: `${templates.find((t) => t.slug === slug)?.name || 'Resume'}`,
              templateSlug: slug,
              flow,
              ...(importedContent ? { content: importedContent } : {}),
            }),
          });
        } else {
          throw err;
        }
      }
      router.push(`/app/resumes/${created.resume.id}/edit`);
    } catch (err) {
      if (err instanceof ClientApiError && err.status === 402) {
        setError('You have reached your active plan’s resume limit. Open Billing to change plans, or choose “Keep on this device only” for local drafts.');
      } else {
        setError(err instanceof Error ? err.message : 'Could not create resume.');
      }
      setCreatingSlug(null);
    }
  }

  async function duplicateResume(r: ResumeWithMeta) {
    setBusyId(r.id);
    setError(null);
    try {
      const res = await apiFetch<{ resume: { id: string } }>(`/api/resumes/${r.id}/duplicate`, {
        method: 'POST',
        headers: { 'Idempotency-Key': newIdempotencyKey() },
        body: JSON.stringify({}),
      });
      setNotice(`Duplicated “${r.title}”. Opening your copy.`);
      router.push(`/app/resumes/${res.resume.id}/edit`);
    } catch (e) {
      if (e instanceof ClientApiError && e.status === 402) setError(e.message + ' Upgrade on the Billing page or free local editing on this device to continue.');
      else setError(e instanceof Error ? e.message : 'Duplicate failed.');
    } finally {
      setBusyId(null);
    }
  }

  async function deleteResume(r: ResumeWithMeta) {
    setBusyId(r.id);
    setError(null);
    try {
      await apiFetch(`/api/resumes/${r.id}`, { method: 'DELETE' });
      setResumes((prev) => prev.filter((x) => x.id !== r.id));
      setDeleted((prev) => [{ id: r.id, title: r.title, deletedAt: new Date().toISOString() }, ...prev]);
      setConfirmDelete(null);
      setNotice(`Moved “${r.title}” to recently deleted. It is permanently purged after 7 days; you can restore it below anytime before then.`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Delete failed.');
    } finally {
      setBusyId(null);
    }
  }

  async function restoreResume(id: string) {
    setBusyId(id);
    setError(null);
    try {
      await apiFetch(`/api/resumes/${id}/restore`, { method: 'POST' });
      setDeleted((prev) => prev.filter((d) => d.id !== id));
      await refresh();
      setNotice('Resume restored to your active resumes.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Restore failed (if your resume limit is full, free up space first).');
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">My resumes</h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
            {user ? (user.isAnonymous ? 'You are in a guest session — create a free account anytime to keep your work for good.' : `Signed in as ${user.email || user.name}`) : 'You are browsing without an account — start on this device or sign in for cloud sync.'}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button asChild className="min-h-11"><Link href="/app/new"><FilePlus2 className="mr-2 h-4 w-4" /> New resume</Link></Button>
          <Button variant="outline" className="min-h-11" onClick={() => setImportOpen(true)} data-testid="open-import"><Upload className="mr-2 h-4 w-4" /> Import PDF / DOCX</Button>
        </div>
      </div>

      {error ? <Alert variant="danger" title="Action needed">{error}</Alert> : null}
      {notice ? <Alert variant="success">{notice}</Alert> : null}
      {user && !user.isAnonymous && !user.emailVerified ? (
        <Alert variant="warning" title="Email not verified yet">
          You can edit and download your free PDF. To buy a plan you must verify your email first. <Link href="/verify" className="font-semibold underline">Open verification page</Link>.
        </Alert>
      ) : null}

      {user?.isAnonymous ? (
        <div className="rounded-xl border border-blue-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <GuestUpgradeCard />
        </div>
      ) : null}

      <div className="grid gap-4 md:grid-cols-3">
        <Card className="md:col-span-2">
          <CardHeader className="pb-3"><CardTitle className="flex items-center gap-2 text-base"><Sparkles className="h-4 w-4 text-[#1D4ED8]" /> Your credits &amp; entitlements</CardTitle></CardHeader>
          <CardContent>
            {status ? (
              <div className="space-y-3">
                <div>
                  <div className="flex items-center justify-between text-sm">
                    <span className="font-medium">Light AI credits available</span>
                    <span className="font-semibold">{status.credits.light} left</span>
                  </div>
                  <Progress value={Math.max(0, Math.min(100, (status.credits.light / 300) * 100))} className="mt-1.5" />
                </div>
                <div className="flex flex-wrap gap-1.5 text-xs">
                  <Badge variant="neutral">{status.entitlements.tailoring ? 'Tailoring unlocked' : 'Basic keyword match free'}</Badge>
                  <Badge variant={status.entitlements.premiumPdf ? 'pro' : 'free'}>{status.entitlements.premiumPdf ? 'Pro PDF unlocked' : 'Free PDF on 3 free templates'}</Badge>
                  <Badge variant={status.entitlements.docxDownload ? 'pro' : 'neutral'}>{status.entitlements.docxDownload ? 'DOCX unlocked' : 'DOCX needs paid unlock'}</Badge>
                  <Badge variant="neutral">Deep runs: {status.credits.deep}</Badge>
                </div>
              </div>
            ) : (
              <p className="text-sm text-slate-600 dark:text-slate-300">Manual editing, free ATS scoring and basic free PDF download work without spending AI credits. Sign in or continue as guest to see your cloud credit balance.</p>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-3"><CardTitle className="text-base">Quick flow builders</CardTitle></CardHeader>
          <CardContent className="space-y-2 text-sm">
            <Link href="/app/new?flow=fresher" className="flex min-h-11 items-center justify-between rounded-lg border border-slate-200 px-3 hover:border-[#1D4ED8] dark:border-slate-700">Student / fresher <span className="text-xs text-slate-500">Projects first</span></Link>
            <Link href="/app/new?flow=experienced" className="flex min-h-11 items-center justify-between rounded-lg border border-slate-200 px-3 hover:border-[#1D4ED8] dark:border-slate-700">Experienced professional <span className="text-xs text-slate-500">Work impact</span></Link>
            <Link href="/app/new?flow=career_switch" className="flex min-h-11 items-center justify-between rounded-lg border border-slate-200 px-3 hover:border-[#1D4ED8] dark:border-slate-700">Career switch <span className="text-xs text-slate-500">Skills bridge</span></Link>
          </CardContent>
        </Card>
      </div>

      <section aria-labelledby="active-resumes-heading">
        <h2 id="active-resumes-heading" className="mb-3 text-lg font-semibold">Saved resumes ({resumes.length})</h2>
        {resumes.length === 0 ? (
          <EmptyState
            title={user ? 'No cloud resumes yet — start in under 15 minutes' : 'Start your first resume in one click'}
            description="Pick a template below, answer plain questions about your real work, or import an existing PDF/DOCX for review. Nothing fake gets added."
            action={<Button onClick={() => router.push('/app/new')}><FilePlus2 className="mr-2 h-4 w-4" /> Create my first resume</Button>}
            icon={<FileText className="h-6 w-6" />}
          />
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {resumes.map((r) => (
              <Card key={r.id} data-testid={`resume-card-${r.id}`}>
                <CardHeader className="pb-2">
                  <div className="flex items-start justify-between gap-2">
                    <CardTitle className="line-clamp-2 text-base">{r.title}</CardTitle>
                    <Badge variant={r.templateTier === 'pro' ? 'pro' : 'free'}>{r.templateTier === 'pro' ? 'Pro template' : 'Free template'}</Badge>
                  </div>
                  <p className="text-xs text-slate-500">{r.templateName} · Updated {formatDate(r.updatedAt)}</p>
                </CardHeader>
                <CardContent className="space-y-3">
                  {r.parentId ? <p className="text-xs text-slate-500">Tailored copy — original stays untouched.</p> : null}
                  <div className="grid grid-cols-2 gap-2">
                    <Button asChild size="sm" className="min-h-11"><Link href={`/app/resumes/${r.id}/edit`}>Edit</Link></Button>
                    <Button asChild size="sm" variant="outline" className="min-h-11"><Link href={`/app/resumes/${r.id}/analyze`}>Analyze</Link></Button>
                    <Button size="sm" variant="outline" className="min-h-11" onClick={() => void duplicateResume(r)} disabled={busyId === r.id}>
                      <Copy className="mr-1.5 h-3.5 w-3.5" /> Duplicate
                    </Button>
                    <Button size="sm" variant="ghost" className="min-h-11 text-red-700" onClick={() => setConfirmDelete(r)} disabled={busyId === r.id}>
                      <Trash2 className="mr-1.5 h-3.5 w-3.5" /> Delete
                    </Button>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </section>

      <section aria-labelledby="templates-dash-heading" className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 id="templates-dash-heading" className="text-lg font-semibold">Start from one of the 6 MVP templates</h2>
          <Link href="/templates" className="text-sm text-[#1D4ED8] hover:underline">Preview all templates</Link>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {templates.map((t) => (
            <div key={t.slug} className="flex flex-col justify-between rounded-lg border border-slate-200 p-3 dark:border-slate-700">
              <div>
                <div className="flex items-center justify-between gap-2">
                  <p className="font-semibold text-sm">{t.name}</p>
                  <Badge variant={t.tier === 'pro' ? 'pro' : 'free'}>{t.tier === 'pro' ? 'Pro' : 'Free'}</Badge>
                </div>
                <p className="mt-1 text-xs text-slate-500">{t.tagline || `${t.class} · ${t.tier === 'pro' ? 'Paid access for styled export' : 'Free PDF included'}`}</p>
              </div>
              <Button size="sm" variant={t.tier === 'pro' ? 'outline' : 'default'} className="mt-3 min-h-11" onClick={() => void createFromTemplate(t.slug)} disabled={creatingSlug !== null}>
                {creatingSlug === t.slug ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : null}
                Use {t.name}
              </Button>
            </div>
          ))}
        </div>
      </section>

      {localDrafts.length > 0 ? (
        <section className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="text-base font-semibold">Drafts saved on this device ({localDrafts.length})</h2>
          <p className="mt-1 text-xs text-slate-500">Stored in your browser storage. Sign in and open a draft to sync it to your account — nothing is lost when you create an account.</p>
          <ul className="mt-3 grid gap-2 sm:grid-cols-2">
            {localDrafts.slice(0, 6).map((d) => (
              <li key={d.localId} className="flex items-center justify-between rounded-md border border-slate-200 px-3 py-2 text-sm dark:border-slate-700">
                <div>
                  <p className="font-medium">{d.title}</p>
                  <p className="text-xs text-slate-500">{formatDateTime(d.updatedAt)}</p>
                </div>
                {d.cloudId ? <Button asChild size="sm" variant="outline"><Link href={`/app/resumes/${d.cloudId}/edit`}>Open</Link></Button> : <Button asChild size="sm" variant="outline"><Link href={`/app/new?localDraft=${encodeURIComponent(d.localId)}`}>Open</Link></Button>}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {deleted.length > 0 ? (
        <section className="rounded-xl border border-slate-200 p-4 dark:border-slate-800">
          <h2 className="text-base font-semibold">Recently deleted — kept 7 days</h2>
          <ul className="mt-3 space-y-2">
            {deleted.map((d) => (
              <li key={d.id} className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-slate-100 px-3 py-2 text-sm dark:bg-slate-900">
                <span>{d.title} <span className="text-xs text-slate-500">(deleted {formatDate(d.deletedAt)})</span></span>
                <Button size="sm" variant="outline" className="min-h-9" onClick={() => void restoreResume(d.id)} disabled={busyId === d.id}>
                  <RotateCcw className="mr-1.5 h-3.5 w-3.5" /> Restore
                </Button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <ImportReviewModal
        open={importOpen}
        onOpenChange={setImportOpen}
        onCreateNewFromImport={(draft) => {
          void createFromTemplate('ats-classic', 'general', draft);
        }}
      />

      {confirmDelete ? (
        <div role="dialog" aria-modal="true" aria-label="Confirm delete resume" className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <Card className="w-full max-w-md">
            <CardHeader><CardTitle>Delete “{confirmDelete.title}”?</CardTitle></CardHeader>
            <CardContent className="space-y-4 text-sm">
              <p>Your resume is hidden immediately and permanently deleted from our database 7 days from now. You can undo (restore) from the dashboard during those 7 days.</p>
              <div className="flex justify-end gap-2">
                <Button variant="outline" onClick={() => setConfirmDelete(null)} disabled={busyId !== null}>Cancel</Button>
                <Button variant="destructive" onClick={() => void deleteResume(confirmDelete)} disabled={busyId !== null}>
                  {busyId === confirmDelete.id ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : null} Delete for now
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      ) : null}
    </div>
  );
}

function flowLabel(flow: ResumeFlow): string {
  if (flow === 'fresher') return 'Fresher';
  if (flow === 'experienced') return 'Experienced';
  if (flow === 'career_switch') return 'Career switch';
  return 'General';
}
