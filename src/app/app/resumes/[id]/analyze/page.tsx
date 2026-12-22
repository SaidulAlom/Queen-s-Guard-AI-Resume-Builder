import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getCurrentUser } from '@/lib/auth';
import { getOwnedResumeWithMeta } from '@/lib/server-resumes';
import { AnalyzePageClient } from '@/components/resume/analyze-page-client';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'ATS analysis' };

export default async function AnalyzeResumePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await getCurrentUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(`/app/resumes/${id}/analyze`)}`);
  const resume = await getOwnedResumeWithMeta(user.id, id).catch(() => null);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">{resume ? resume.title : 'Resume'} — ATS estimate</h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">Deterministic code-based scoring (same input = same score). Paste a job description for a job-fit estimate.</p>
        </div>
        {resume ? (
          <div className="flex flex-wrap gap-2">
            <Link href={`/app/resumes/${id}/edit`} className="rounded-lg bg-[#1D4ED8] px-4 py-2 text-sm font-semibold text-white">Open in editor</Link>
            <Link href={`/app/resumes/${id}/edit?tab=export`} className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium dark:border-slate-600">Download</Link>
          </div>
        ) : null}
      </div>

      {resume ? (
        <AnalyzePageClient resumeId={resume.id} content={resume.content} templateClass={resume.templateClass} />
      ) : (
        <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
          <p>We could not find that resume in your account (or it was soft-deleted within the last 7 days).</p>
          <Link href="/app" className="mt-3 inline-block font-semibold text-[#1D4ED8] underline">Go to my dashboard</Link>
        </div>
      )}
    </div>
  );
}
