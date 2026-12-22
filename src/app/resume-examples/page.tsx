import type { Metadata } from 'next';
import Link from 'next/link';
import { MarketingShell } from '@/components/public/marketing-shell';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { FICTIONAL_EXAMPLES } from '@/lib/content/examples';
import { publicMetadata } from '@/lib/seo';

export const metadata: Metadata = publicMetadata({
  title: 'Fictional Resume Examples by Profession (Clearly Labelled Samples)',
  description: 'Sample resume layouts for fresher software engineers, data analysts, nurses, accountants, teachers, career switchers and more — explicitly fictional examples, not customer reviews.',
  path: '/resume-examples',
});

export default function ResumeExamplesIndexPage() {
  return (
    <MarketingShell>
      <section className="border-b border-slate-200 bg-white py-12 dark:border-slate-800 dark:bg-slate-900">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <Badge variant="warning">100% fictional sample personas</Badge>
          <h1 className="mt-3 text-3xl font-extrabold tracking-tight sm:text-4xl">Resume examples for common Indian job roles</h1>
          <p className="mt-3 max-w-3xl text-sm leading-relaxed text-slate-600 dark:text-slate-300">
            Every person, employer name and education institute on these pages is an <strong>explicitly fictional sample</strong> created only to demonstrate structure — never real testimonials or claimed customer results. Copy the structure for your own page, never copy another person’s accomplishments as your own.
          </p>
        </div>
      </section>
      <div className="mx-auto grid max-w-6xl gap-5 px-4 py-10 sm:grid-cols-2 sm:px-6 lg:grid-cols-3">
        {FICTIONAL_EXAMPLES.map((ex) => (
          <Link key={ex.slug} href={`/resume-examples/${ex.slug}`} className="block focus:outline-none">
            <Card className="h-full transition hover:border-[#1D4ED8]">
              <CardContent className="space-y-2 p-5">
                <div className="flex items-center gap-2">
                  <Badge variant="outline">Fictional</Badge>
                  <Badge variant={ex.flow === 'fresher' ? 'free' : 'default'}>{ex.flow === 'fresher' ? 'Fresher' : ex.flow === 'career_switch' ? 'Career switch' : 'Experienced'}</Badge>
                </div>
                <h2 className="text-lg font-bold text-slate-900 dark:text-white">{ex.professionLabel}</h2>
                <p className="text-xs font-medium text-[#1D4ED8]">Target: {ex.targetRole}</p>
                <p className="text-xs leading-relaxed text-slate-500">{ex.intro}</p>
              </CardContent>
            </Card>
          </Link>
        ))}
      </div>
    </MarketingShell>
  );
}
