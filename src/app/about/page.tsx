import type { Metadata } from 'next';
import Link from 'next/link';
import { MarketingShell } from '@/components/public/marketing-shell';
import { Card, CardContent } from '@/components/ui/card';
import { getPublicBusinessInfo } from '@/lib/settings';
import { publicMetadata } from '@/lib/seo';

export const metadata: Metadata = publicMetadata({
  title: 'About QueensGuard Resume — Built for Honest Job Seekers in India',
  description: 'Why we built QueensGuard Resume: truthful AI assistance, transparent INR pricing, and clean downloadable resumes for job seekers in India.',
  path: '/about',
});

export default async function AboutPage() {
  const biz = await getPublicBusinessInfo();
  return (
    <MarketingShell>
      <section className="border-b border-slate-200 bg-white py-12 dark:border-slate-800 dark:bg-slate-900">
        <div className="mx-auto max-w-3xl px-4 sm:px-6">
          <h1 className="text-3xl font-extrabold tracking-tight sm:text-4xl">About QueensGuard</h1>
          <p className="mt-3 text-lg text-slate-600 dark:text-slate-300">Built so a job seeker in India does not have to choose between sounding impressive and telling the truth.</p>
        </div>
      </section>
      <div className="mx-auto max-w-3xl space-y-8 px-4 py-10 sm:px-6 leading-relaxed text-slate-700 dark:text-slate-200">
        <section>
          <h2 className="mb-2 text-xl font-bold text-slate-900 dark:text-white">The problem we care about</h2>
          <p>Many resume builders in India either lock your PDF behind a surprise paywall right at the download button, or sell “AI rewriting” that quietly invents achievements, fake numbers and skills you never touched. Both hurt real candidates — especially freshers, people taking career breaks, and applicants outside metro cities.</p>
          <p className="mt-3">QueensGuard’s approach is straightforward: manual editing is free, a clean basic PDF download is free, AI suggestions are checked against a fact ledger made from your own details, and any paid plan’s exact price and renewal terms sit right beside its button.</p>
        </section>

        <section>
          <h2 className="mb-2 text-xl font-bold text-slate-900 dark:text-white">Why Assam and the North-East are in our plan</h2>
          <p>Job seekers in Guwahati, Jorhat, Silchar, Dibrugarh, Shillong and neighbouring North-Eastern states often juggle local corporate roles, campus drives, hospitality work, public-sector forms and applications to employers in metro cities. Generic US-centric advice (like “omit CGPA and only list single-word action verbs without context”) does not always fit local reality.</p>
          <p className="mt-3">Our guides and sample layouts are written with Indian contexts in mind — A4 paper by default, Assam and North-East campus and hospitality examples alongside Bengaluru tech and banking resumes.</p>
        </section>

        <section>
          <h2 className="mb-2 text-xl font-bold text-slate-900 dark:text-white">What we will never do</h2>
          <ul className="list-disc space-y-1.5 pl-5">
            <li>Invent employers, degrees, certificates or numbers and call them yours.</li>
            <li>Guarantee an interview or job placement (read our <Link href="/faq" className="text-[#1D4ED8] underline">honest ATS explanation</Link>).</li>
            <li>Show fake reviews, fake customer counts, fake countdown timers or pre-ticked renewals.</li>
            <li>Hide that our rule-based builder is rule-based by labelling it “live GPT/Claude/Gemini AI”.</li>
          </ul>
        </section>

        <Card>
          <CardContent className="space-y-1 text-sm">
            <p className="font-semibold">Operator details</p>
            <p>Operator name: {biz.operator}</p>
            <p>Launch domain: {biz.launchDomain}</p>
            <p>Support: <a href={`mailto:${biz.supportEmail}`} className="text-[#1D4ED8] underline">{biz.supportEmail}</a> · Grievance: <a href={`mailto:${biz.grievanceEmail}`} className="text-[#1D4ED8] underline">{biz.grievanceEmail}</a></p>
            <p className="text-xs text-slate-500">We do not publish a fabricated company registration number, office address or team headcount. Verified business registration and postal details will be added from our public settings before payment gateway activation.</p>
          </CardContent>
        </Card>
      </div>
    </MarketingShell>
  );
}
