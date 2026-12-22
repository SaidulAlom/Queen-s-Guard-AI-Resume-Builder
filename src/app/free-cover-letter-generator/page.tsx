import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { MarketingShell } from '@/components/public/marketing-shell';
import { PublicCoverLetterForm } from '@/components/public/public-tools';
import { publicMetadata } from '@/lib/seo';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = publicMetadata({
  title: 'Free Cover Letter Generator — Fact-Locked, 4 Tones, 200–350 Words',
  description: 'Create a clean 200–350 word cover letter from your real facts in formal, friendly, confident or concise tone. 1 free letter per day per network.',
  path: '/free-cover-letter-generator',
});

export default async function FreeCoverLetterPage() {
  const nonce = (await headers()).get('x-nonce') ?? undefined;
  return (
    <MarketingShell>
      <section className="border-b border-slate-200 bg-white py-12 dark:border-slate-800 dark:bg-slate-900">
        <div className="mx-auto max-w-4xl px-4 sm:px-6">
          <h1 className="text-3xl font-extrabold tracking-tight sm:text-4xl">Free cover letter generator</h1>
          <p className="mt-3 text-base leading-relaxed text-slate-600 dark:text-slate-300">
            Tell us your real name, the role and company you are applying to (you type the company — we never invent one), and two or three things you actually did. Our rule-based fact-locked writer turns your facts into a polite letter in Formal, Friendly, Confident or Concise tone.
          </p>
        </div>
      </section>
      <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6">
        <PublicCoverLetterForm nonce={nonce} />
      </div>
    </MarketingShell>
  );
}
