'use client';

import { useEffect, useState } from 'react';
import { History, RotateCcw, Loader2 } from 'lucide-react';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Alert } from '@/components/ui/alert';
import { apiFetch } from '@/lib/client-api';
import type { ResumeWithMeta } from '@/features/templates/types';

interface VersionItem {
  id: string;
  version: number;
  title: string;
  content: unknown;
  design: unknown;
  createdAt: string;
}

export function VersionsModal({
  open,
  onOpenChange,
  resumeId,
  currentVersion,
  onRestored,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  resumeId: string;
  currentVersion: number;
  onRestored: (resume: ResumeWithMeta) => void;
}) {
  const [versions, setVersions] = useState<VersionItem[] | null>(null);
  const [busyVersion, setBusyVersion] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    let active = true;
    apiFetch<{ versions: VersionItem[] }>(`/api/resumes/${resumeId}/versions`)
      .then((res) => { if (active) setVersions(res.versions); })
      .catch((err) => { if (active) setError(err instanceof Error ? err.message : 'Could not load snapshots.'); });
    return () => { active = false; };
  }, [open, resumeId]);

  async function restore(v: VersionItem) {
    setBusyVersion(v.version);
    setError(null);
    try {
      const res = await apiFetch<{ version: number; resume: ResumeWithMeta }>(`/api/resumes/${resumeId}/versions`, {
        method: 'POST',
        body: JSON.stringify({ restoreVersion: v.version, expectedVersion: currentVersion }),
      });
      onRestored(res.resume);
      onOpenChange(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not restore this snapshot. Your latest version is untouched.');
    } finally {
      setBusyVersion(null);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title="Version history" description="We keep your last 20 saved snapshots on the server. Restoring always creates a NEW version — your current version is never rewritten." className="max-w-2xl">
        {error ? <Alert variant="danger" className="mb-3">{error}</Alert> : null}
        {!versions && !error ? (
          <p className="py-8 text-center text-sm text-slate-500"><Loader2 className="mx-auto mb-2 h-5 w-5 animate-spin" /> Loading snapshots…</p>
        ) : null}
        {versions && versions.length === 0 ? (
          <p className="py-6 text-center text-sm text-slate-500">No snapshots yet — snapshots are saved automatically as you save to the cloud.</p>
        ) : null}
        <ul className="space-y-2.5">
          {(versions ?? []).map((v) => {
            const content = v.content as { summary?: string; personal?: { fullName?: string } };
            return (
              <li key={v.id} className="flex flex-col gap-2 rounded-lg border border-slate-200 p-3 dark:border-slate-700 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
                    <History className="h-3.5 w-3.5 text-[#1D4ED8]" /> Version {v.version} {v.version === currentVersion ? <span className="text-xs font-normal text-[#15803D]">(current)</span> : null}
                  </p>
                  <p className="text-xs text-slate-500">{new Date(v.createdAt).toLocaleString('en-IN')} · {v.title}</p>
                  {content.summary ? <p className="mt-1 line-clamp-1 text-xs text-slate-600 dark:text-slate-300">{content.summary}</p> : null}
                </div>
                {v.version !== currentVersion ? (
                  <Button type="button" size="sm" variant="outline" className="min-h-11 shrink-0" disabled={busyVersion !== null} onClick={() => restore(v)}>
                    <RotateCcw className="h-3.5 w-3.5" /> {busyVersion === v.version ? 'Restoring…' : 'Restore as new version'}
                  </Button>
                ) : null}
              </li>
            );
          })}
        </ul>
      </DialogContent>
    </Dialog>
  );
}
