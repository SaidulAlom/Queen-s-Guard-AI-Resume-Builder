'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Loader2, Save, ShieldCheck, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { apiFetch } from '@/lib/client-api';
import { buildFactLedger } from '@/features/resume/facts';
import { validateFactGrounding } from '@/lib/ai/fact-validator';
import { createEmptyResumeContent, type ResumeContent } from '@/features/resume/schema';
import { createDefaultDesign } from '@/features/templates/catalog';
import { wordCount } from '@/lib/utils';
import { ExportControls } from '@/components/resume/export-modal';

export function CoverLetterStudio({
  letter, resumes,
}: {
  letter: {
    id: string; title: string; company: string; roleTitle: string;
    tone: 'formal' | 'friendly' | 'confident' | 'concise'; resumeId: string | null;
    content: string; factIds: string[];
  };
  resumes: Array<{ id: string; title: string; content: ResumeContent }>;
}) {
  const router = useRouter();
  const [title, setTitle] = useState(letter.title);
  const [company, setCompany] = useState(letter.company);
  const [roleTitle, setRoleTitle] = useState(letter.roleTitle);
  const [tone, setTone] = useState(letter.tone);
  const [resumeId, setResumeId] = useState(letter.resumeId || resumes[0]?.id || '');
  const [text, setText] = useState(letter.content);
  const [factIds, setFactIds] = useState<string[]>(letter.factIds);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [busyDraft, setBusyDraft] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const selectedResume = useMemo(() => resumes.find((r) => r.id === resumeId) ?? resumes[0] ?? null, [resumes, resumeId]);
  const fallbackContent = useMemo(() => createEmptyResumeContent('general'), []);
  const previewContent = selectedResume?.content ?? fallbackContent;

  const groundingIssues = useMemo(() => {
    if (!selectedResume) return [];
    const ledger = buildFactLedger(selectedResume.content);
    const result = validateFactGrounding({
      text,
      facts: ledger.map((f) => ({ id: f.id, type: f.type, text: f.text })),
      sourceContextText: `${company} ${roleTitle} ${selectedResume.content.personal.location}`,
      checkEntities: false,
    });
    return result.issues.filter((i) => i.code !== 'MISSING_FACT_CITATION' && i.code !== 'INSTRUCTION_LEAK').slice(0, 5);
  }, [text, selectedResume, company, roleTitle]);

  const words = wordCount(text);

  async function saveChanges() {
    setSaving(true);
    setError(null);
    setMessage(null);
    try {
      await apiFetch(`/api/cover-letters/${letter.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ title, company, roleTitle, tone, resumeId: resumeId || null, content: text, factIds }),
      });
      setDirty(false);
      setMessage('Saved to your account.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Save failed.');
    } finally {
      setSaving(false);
    }
  }

  async function regenerate() {
    if (!selectedResume) {
      setError('Select a saved resume to build from.');
      return;
    }
    setBusyDraft(true);
    setError(null);
    try {
      const r = await apiFetch<{ plainText: string; wordCount: number; factIds: string[]; modeLabel: string }>('/api/cover-letters/draft', {
        method: 'POST',
        body: JSON.stringify({ resumeId: selectedResume.id, content: selectedResume.content, company, roleTitle, tone }),
      });
      setText(r.plainText);
      setFactIds(r.factIds);
      setDirty(true);
      setMessage(`${r.modeLabel} Review every line, edit freely, then click Save.`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Draft generation failed.');
    } finally {
      setBusyDraft(false);
    }
  }

  async function deleteLetter() {
    setDeleting(true);
    try {
      await apiFetch(`/api/cover-letters/${letter.id}`, { method: 'DELETE' });
      router.push('/app/cover-letters');
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Delete failed.');
      setDeleting(false);
    }
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_440px]">
      <div className="space-y-5">
        <Card>
          <CardHeader>
            <CardTitle className="text-xl">{title}</CardTitle>
            <p className="text-xs text-slate-500">Rule-based fact-locked letter built from facts in your chosen resume · 200–350 words target · 0 AI credits used by builder</p>
          </CardHeader>
          <CardContent className="space-y-4">
            {error ? <Alert variant="danger">{error}</Alert> : null}
            {message ? <Alert variant="success">{message}</Alert> : null}

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <Label htmlFor="letter-title">Letter title</Label>
                <Input id="letter-title" value={title} onChange={(e) => { setTitle(e.target.value); setDirty(true); }} className="mt-1" maxLength={120} />
              </div>
              <div>
                <Label htmlFor="letter-resume">Facts from resume</Label>
                <Select id="letter-resume" value={resumeId} onChange={(e) => { setResumeId(e.target.value); setDirty(true); }} className="mt-1">
                  {resumes.length === 0 ? <option value="">No saved resumes</option> : null}
                  {resumes.map((r) => <option key={r.id} value={r.id}>{r.title}</option>)}
                </Select>
              </div>
              <div>
                <Label htmlFor="letter-company">Target company (typed by you)</Label>
                <Input id="letter-company" value={company} onChange={(e) => { setCompany(e.target.value); setDirty(true); }} className="mt-1" placeholder="e.g. TCS" maxLength={180} />
              </div>
              <div>
                <Label htmlFor="letter-role">Target job role (typed by you)</Label>
                <Input id="letter-role" value={roleTitle} onChange={(e) => { setRoleTitle(e.target.value); setDirty(true); }} className="mt-1" placeholder="e.g. Data Analyst" maxLength={160} />
              </div>
              <div>
                <Label htmlFor="letter-tone">Tone</Label>
                <Select id="letter-tone" value={tone} onChange={(e) => { setTone(e.target.value as typeof tone); setDirty(true); }} className="mt-1">
                  <option value="formal">Formal</option>
                  <option value="friendly">Friendly</option>
                  <option value="confident">Confident</option>
                  <option value="concise">Concise</option>
                </Select>
              </div>
              <div className="flex items-end">
                <Button type="button" variant="outline" onClick={() => void regenerate()} disabled={busyDraft || !selectedResume} className="w-full min-h-11">
                  {busyDraft ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <ShieldCheck className="mr-2 h-4 w-4" />}
                  Rebuild from resume facts (0 credits)
                </Button>
              </div>
            </div>

            <div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Label htmlFor="letter-body">Cover letter text (editable)</Label>
                <span className={`text-xs font-medium ${words >= 180 && words <= 360 ? 'text-[#15803D]' : 'text-[#B45309]'}`}>{words} words</span>
              </div>
              <Textarea id="letter-body" value={text} onChange={(e) => { setText(e.target.value); setDirty(true); }} rows={18} className="mt-1 font-sans leading-relaxed" />
            </div>

            {groundingIssues.length > 0 ? (
              <Alert variant="warning" title="Fact check warning — please review these lines">
                <ul className="mt-1 list-disc space-y-1 pl-4 text-xs">
                  {groundingIssues.map((iss, idx) => <li key={idx}>{iss.message}</li>)}
                </ul>
                <p className="mt-2 text-xs">Only keep details from your real experience. Export is blocked only on placeholder markers, never on truthful edits you make yourself.</p>
              </Alert>
            ) : (
              <p className="text-xs text-[#15803D]">No unsupported numbers, degrees or certificate phrases detected against your selected resume&apos;s fact ledger.</p>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Button onClick={() => void saveChanges()} disabled={saving} className="min-h-11">
                  {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />} Save letter
                </Button>
                {dirty ? <Badge variant="warning">Unsaved changes</Badge> : <Badge variant="outline">Saved</Badge>}
              </div>
              <Button variant="ghost" onClick={() => void deleteLetter()} disabled={deleting} className="min-h-11 text-red-700">
                <Trash2 className="mr-1.5 h-4 w-4" /> Delete letter
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="space-y-4">
        {dirty ? <Alert variant="warning" title="Save before downloading">You have unsaved edits. Click “Save letter” first so the PDF/DOCX includes them.</Alert> : null}
        <Card>
          <CardContent className="p-4">
            <h2 className="mb-3 text-base font-semibold">Download letter</h2>
            <p className="mb-3 text-xs text-slate-600 dark:text-slate-300">Cover letter PDF &amp; DOCX download is included in the Premium Download (30-day cover-letter extra) and Pro passes — check live plan cards below if your account is not unlocked for letters.</p>
            <ExportControls
              kind="cover_letter"
              coverLetterId={letter.id}
              resumeId={resumeId || undefined}
              title={title}
              content={previewContent}
              design={createDefaultDesign('ats-classic')}
              templateSlug="ats-classic"
              templateTier="free"
              paper="A4"
              compactPreview
              coverLetterPreviewText={text}
            />
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 text-xs text-slate-600 dark:text-slate-300">
            <p className="font-semibold text-slate-900 dark:text-white">Need a tailored cover letter for a specific job description?</p>
            <p className="mt-1">Our cover letter AI task uses your resume facts and a pasted JD (5 light credits, requires AI provider consent). Open Billing or your editor&apos;s AI panel to grant consent if you want AI writing help; manual editing here never needs AI consent.</p>
            <Link href="/pricing" className="mt-2 inline-block font-semibold text-[#1D4ED8] underline">See live plans &amp; exact terms</Link>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
