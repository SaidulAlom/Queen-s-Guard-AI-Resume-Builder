'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2, Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Alert } from '@/components/ui/alert';
import { apiFetch } from '@/lib/client-api';
import type { ResumeContent } from '@/features/resume/schema';
import { buildFactLockedCoverLetter } from '@/lib/cover-letter-builder';
import { buildFactLedger } from '@/features/resume/facts';

export function CoverLettersIndexClient({ resumes }: { resumes: Array<{ id: string; title: string; content: ResumeContent }>; existingCount: number }) {
  const router = useRouter();
  const [resumeId, setResumeId] = useState(resumes[0]?.id || '');
  const [company, setCompany] = useState('');
  const [roleTitle, setRoleTitle] = useState('');
  const [tone, setTone] = useState<'formal' | 'friendly' | 'confident' | 'concise'>('formal');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function createLetter(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!resumes.length) {
      setError('Please create or import a resume first so your cover letter is built only from your real facts.');
      return;
    }
    setBusy(true);
    try {
      const r = resumes.find((x) => x.id === resumeId) ?? resumes[0]!;
      const ledger = buildFactLedger(r.content);
      const built = buildFactLockedCoverLetter({
        content: r.content,
        ledger,
        ...(company ? { company } : {}),
        ...(roleTitle ? { roleTitle } : {}),
        tone,
      });
      const res = await apiFetch<{ coverLetter: { id: string } }>('/api/cover-letters', {
        method: 'POST',
        body: JSON.stringify({
          title: `${roleTitle || 'Cover letter'}${company ? ` — ${company}` : ''}`.slice(0, 115),
          resumeId: r.id,
          company,
          roleTitle,
          tone,
          content: built.plainText,
          factIds: built.factIds,
        }),
      });
      router.push(`/app/cover-letters/${res.coverLetter.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create cover letter.');
      setBusy(false);
    }
  }

  return (
    <Card>
      <CardHeader><CardTitle className="text-lg">Create a cover letter from your resume</CardTitle></CardHeader>
      <CardContent>
        {error ? <Alert variant="danger" className="mb-4">{error}</Alert> : null}
        <form onSubmit={createLetter} className="grid gap-4 md:grid-cols-2">
          <div>
            <Label htmlFor="cl-resume">Source resume (facts come from here only)</Label>
            <Select id="cl-resume" className="mt-1" value={resumeId} onChange={(e) => setResumeId(e.target.value)}>
              {resumes.length === 0 ? <option value="">No saved resume yet — create one free first</option> : null}
              {resumes.map((r) => <option key={r.id} value={r.id}>{r.title}</option>)}
            </Select>
          </div>
          <div>
            <Label htmlFor="cl-tone">Tone</Label>
            <Select id="cl-tone" className="mt-1" value={tone} onChange={(e) => setTone(e.target.value as typeof tone)}>
              <option value="formal">Formal</option>
              <option value="friendly">Friendly</option>
              <option value="confident">Confident</option>
              <option value="concise">Concise</option>
            </Select>
          </div>
          <div>
            <Label htmlFor="cl-company">Company applying to</Label>
            <Input id="cl-company" className="mt-1" value={company} onChange={(e) => setCompany(e.target.value)} placeholder="e.g. Infosys (the employer you type)" maxLength={180} />
          </div>
          <div>
            <Label htmlFor="cl-role">Job role title</Label>
            <Input id="cl-role" className="mt-1" value={roleTitle} onChange={(e) => setRoleTitle(e.target.value)} placeholder="e.g. Junior Software Engineer" maxLength={160} />
          </div>
          <div className="md:col-span-2 flex flex-wrap items-center gap-3">
            <Button type="submit" disabled={busy || resumes.length === 0} className="min-h-11">
              {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Plus className="mr-2 h-4 w-4" />}
              Build fact-locked draft (0 credits)
            </Button>
            <p className="text-xs text-slate-500">Uses our server-verifiable fact-ledger builder — no external AI needed. Export PDF/DOCX with an eligible cover-letter plan.</p>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
