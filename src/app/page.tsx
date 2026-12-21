import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { getActivePlans } from '@/lib/settings';
import { formatINRFromPaise } from '@/lib/utils';

export default async function HomePage() {
  const plans = await getActivePlans();
  return (
    <main className="mx-auto max-w-5xl px-4 py-16">
      <p className="text-sm font-semibold text-[#1D4ED8]">QueensGuard.tech · Built for truth, not templates that lie</p>
      <h1 className="mt-3 text-4xl font-bold tracking-tight text-slate-900 dark:text-white sm:text-5xl">
        Tailor your real experience to the job... No invented claims. Pay once if you want.
      </h1>
      <p className="mt-4 max-w-2xl text-lg text-slate-600 dark:text-slate-300">
        Build an ATS-readable resume, tailor it to a real job description, and download clean PDF or DOCX files.
      </p>
      <div className="mt-8 flex flex-wrap gap-3">
        <Button asChild size="lg"><Link href="/app">Build my resume — free</Link></Button>
        <Button asChild variant="outline" size="lg"><Link href="/templates">Browse templates</Link></Button>
      </div>
      <section className="mt-14 grid gap-4 sm:grid-cols-2 lg:grid-cols-4" aria-label="Plans from our database">
        {plans.map((plan) => (
          <Card key={plan.id}>
            <CardHeader><CardTitle>{plan.name}</CardTitle></CardHeader>
            <CardContent>
              <p className="text-3xl font-bold">{formatINRFromPaise(plan.price_paise)}</p>
              <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">{plan.description}</p>
            </CardContent>
          </Card>
        ))}
      </section>
    </main>
  );
}
