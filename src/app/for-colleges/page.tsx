import type { Metadata } from 'next';
import Link from 'next/link';
import { headers } from 'next/headers';
import { MarketingShell } from '@/components/public/marketing-shell';
import { ContactForm } from '@/components/public/contact-form';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Alert } from '@/components/ui/alert';
import { publicMetadata } from '@/lib/seo';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = publicMetadata({
  title: 'For Colleges — Free Resume Workshops & Pilots in Assam (Starting in Assam)',
  description: 'Placement cells and colleges in Assam and North-East India: request a free resume workshop and pilot discussion for students. Institutional dashboard is [V2].',
  path: '/for-colleges',
});

export default async function ForCollegesPage() {
  const nonce = (await headers()).get('x-nonce') ?? undefined;

  return (
    <MarketingShell>
      <section className="border-b border-slate-200 bg-white py-12 dark:border-slate-800 dark:bg-slate-900">
        <div className="mx-auto max-w-5xl px-4 sm:px-6">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="default">Starting in Assam</Badge>
            <Badge variant="warning">Institutional portal is [V2]</Badge>
          </div>
          <h1 className="mt-3 text-3xl font-extrabold tracking-tight sm:text-4xl">For colleges, universities &amp; placement cells</h1>
          <p className="mt-3 max-w-3xl text-base leading-relaxed text-slate-600 dark:text-slate-300">
            Help final-year students prepare honest, ATS-readable placement resumes without submitting a flatbed-scanned copy-paste CV. Our growth plan focuses on <strong>free resume workshops and pilot programmes in Assam — including alumni networks</strong>.
          </p>
        </div>
      </section>

      <div className="mx-auto grid max-w-6xl gap-8 px-4 py-10 sm:px-6 lg:grid-cols-[1.2fr_1fr]">
        <div className="space-y-6">
          <div className="grid gap-5 sm:grid-cols-2">
            <Card>
              <CardHeader><CardTitle className="text-base">Free placement workshop</CardTitle></CardHeader>
              <CardContent className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                <p>A practical session for 3rd- and 4th-year students (online via video call, or discuss an in-person session in Assam subject to scheduling) covering:</p>
                <ul className="mt-2 list-disc space-y-1 pl-4 text-xs">
                  <li>One-page fresher layout — education vs projects vs internships</li>
                  <li>Writing bullets from real college projects without fake percentages</li>
                  <li>Using QueensGuard’s free editor and deterministic ATS score live</li>
                  <li>Common campus CV mistakes and honest handling of backlogs/CGPA</li>
                </ul>
              </CardContent>
            </Card>

            <Card>
              <CardHeader><CardTitle className="text-base">Student pilot programme</CardTitle></CardHeader>
              <CardContent className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                <p>Placement cells and alumni committees can express interest in a small pilot cohort where students build real placement CVs using our 3 free ATS templates, deterministic ATS feedback and fact-locked guidance.</p>
                <p className="mt-2 text-xs">We will discuss scope and any institution licensing terms openly with your placement officer — nothing is charged to students by surprise.</p>
              </CardContent>
            </Card>
          </div>

          <Alert variant="warning" title="[V2] Honest scope note on /org and institutional dashboards">
            PRD Section 13 and Section 33 label institutional features — member rosters, bulk invites, placement progress dashboards, institutional billing and white-label portals (<code>/org</code>) — as <strong>[V2]</strong>. They are <strong>not</strong> live as a self-serve dashboard today. Students can use their own individual free accounts and download their own PDFs right now; bulk institutional accounts and progress tracking will not be promised as built until they actually are.
          </Alert>

          <Card>
            <CardHeader><CardTitle className="text-base">What students can already use for free today</CardTitle></CardHeader>
            <CardContent className="grid gap-3 text-xs text-slate-600 sm:grid-cols-2 dark:text-slate-300">
              <div>• <strong>3 free ATS templates</strong> (ATS Classic, Minimalist, Fresher) — clean single-column order suited for campus drives.</div>
              <div>• <strong>Free basic PDF</strong> download with accuracy checkbox — no payment gate at export.</div>
              <div>• <strong>Free ATS score checker</strong> (1/day per network) + signed-in deterministic score &amp; breakdown.</div>
              <div>• <strong>15 one-time light AI credits</strong> on free signup, with explicit consent and fact-locked suggestions.</div>
            </CardContent>
          </Card>

          <p className="text-xs text-slate-500">Placement officers can also share our hand-written <Link href="/blog/assam-northeast-placement-cv" className="text-[#1D4ED8] underline">Campus placement CV guide for Assam &amp; North-East</Link> directly with students.</p>
        </div>

        <Card id="pilot-interest">
          <CardHeader>
            <CardTitle className="text-lg">Register workshop / pilot interest</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="mb-4 text-xs leading-relaxed text-slate-500">This form sends a message straight to our support team’s ticket queue tagged as college interest. It is <strong>not</strong> an automatic enrolment or paid subscription — we will reply to discuss your college’s dates and requirements.</p>
            <ContactForm
              defaultCategory="general"
              lockCategory
              nonce={nonce}
              defaultSubject="College workshop / pilot interest"
              subjectPlaceholder="College workshop / pilot interest — [College name], [City]"
            />
          </CardContent>
        </Card>
      </div>
    </MarketingShell>
  );
}
