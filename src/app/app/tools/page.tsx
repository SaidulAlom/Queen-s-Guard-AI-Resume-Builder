import Link from 'next/link';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Alert } from '@/components/ui/alert';

export const metadata = {
  title: 'Career tools',
  description: 'Career tools roadmap — clearly labelled V2 items alongside working MVP tools.',
};

const v2Tools = [
  { name: 'LinkedIn optimiser', input: 'Pasted profile text (no scraping)', output: 'Headline options and About rewrite', status: 'V2 — planned after MVP launch' },
  { name: 'Professional bio', input: 'Your facts and audience', output: '50, 100 and 200-word bios', status: 'V2 — planned after MVP launch' },
  { name: 'Job application email', input: 'Target role and your resume', output: 'Subject line and application body', status: 'V2 — planned after MVP launch' },
  { name: 'Interview questions', input: 'Your resume and a job description', output: '10–15 questions with answer guidance from your facts', status: 'V2 — planned after MVP launch' },
  { name: 'Resignation letter', input: 'Role, dates and notice period', output: 'Polite letter draft (not legal advice)', status: 'V2 — planned after MVP launch' },
  { name: 'Salary negotiation', input: 'Offer, target and reasons', output: 'Email draft (never invents market salary data)', status: 'V2 — planned after MVP launch' },
  { name: 'Indic translation (Hindi, Assamese, Bengali)', input: 'Resume text and target Indic language', output: 'New reviewed draft with names unchanged; needs Chromium-based PDF renderer because react-pdf can render Indic conjuncts incorrectly', status: 'V2 — blocked on Indic font/conjunct shaping verification' },
  { name: 'Portfolio content', input: 'Your real projects', output: 'Case-study text sections', status: 'V2 — planned after MVP launch' },
];

export default function CareerToolsPage() {
  return (
    <div className="space-y-6">
      <div>
        <div className="flex items-center gap-2">
          <h1 className="text-2xl font-bold">Career tools</h1>
          <Badge variant="warning">V2 roadmap</Badge>
        </div>
        <p className="mt-1 max-w-3xl text-sm text-slate-600 dark:text-slate-300">
          PRD Section 11.8 and Section 32 place the eight career tools below in <strong>V2 (Later)</strong>, not in MVP launch promises. We list them transparently below so you know what is coming — none of them are sold or counted toward any plan&apos;s MVP promises.
        </p>
      </div>

      <Alert variant="info" title="What IS working today in your MVP account">
        <p>Your MVP builder already includes fact-locked resume editing, PDF/DOCX import review, deterministic ATS scoring, JD tailoring diffs (paid feature), and fact-locked cover letters in 4 tones (formal, friendly, confident, concise). Use them from the working links below.</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button asChild size="sm"><Link href="/app">Open my resumes</Link></Button>
          <Button asChild size="sm" variant="outline"><Link href="/app/cover-letters">Cover letter studio</Link></Button>
          <Button asChild size="sm" variant="outline"><Link href="/free-cover-letter-generator">Free cover letter tool</Link></Button>
        </div>
      </Alert>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {v2Tools.map((t) => (
          <Card key={t.name} className="flex flex-col border-dashed">
            <CardHeader className="pb-2">
              <div className="flex items-center justify-between gap-2">
                <CardTitle className="text-base">{t.name}</CardTitle>
                <Badge variant="neutral">V2</Badge>
              </div>
            </CardHeader>
            <CardContent className="flex flex-1 flex-col text-xs text-slate-600 dark:text-slate-300">
              <p><strong>Planned input:</strong> {t.input}</p>
              <p className="mt-1"><strong>Planned output:</strong> {t.output}</p>
              <p className="mt-2 text-[#B45309] font-medium">{t.status}</p>
              <div className="mt-auto pt-4">
                <button type="button" disabled className="min-h-11 w-full cursor-not-allowed rounded-lg border border-slate-200 bg-slate-100 px-3 text-xs font-semibold text-slate-500 dark:border-slate-700 dark:bg-slate-800" aria-disabled="true">
                  Not available yet (V2)
                </button>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      <p className="text-xs text-slate-500">Mobile apps, institutional dashboards (<Link href="/org" className="underline">/org</Link>) and paid human-review marketplaces are also post-MVP items per PRD Section 32.</p>
    </div>
  );
}
