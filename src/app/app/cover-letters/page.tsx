import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getCurrentUser } from '@/lib/auth';
import { createAdminSupabaseClient, createServerSupabaseClient } from '@/lib/supabase/server';
import { mapResumeDbRows } from '@/lib/server-resumes';
import type { ResumeDatabaseRow } from '@/features/templates/types';
import { CoverLettersIndexClient } from '@/components/cover-letter/index-client';
import { formatDateTime } from '@/lib/utils';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Cover letters' };

export default async function CoverLettersPage() {
  const user = await getCurrentUser();
  if (!user) redirect('/login?next=/app/cover-letters');

  const admin = createAdminSupabaseClient();
  const sb = await createServerSupabaseClient();
  const [{ data: letters }, { data: resumeRows }] = await Promise.all([
    admin.from('cover_letters').select('id, title, company, role_title, tone, resume_id, content, updated_at').eq('user_id', user.id).order('updated_at', { ascending: false }).limit(50),
    sb.from('resumes').select('*, resume_templates(slug, name, tier, class)').eq('user_id', user.id).is('deleted_at', null).order('updated_at', { ascending: false }).limit(50),
  ]);
  const resumes = await mapResumeDbRows((resumeRows ?? []) as unknown as ResumeDatabaseRow[]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Cover letters</h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">Built from the facts in your chosen resume — 200–350 words, no invented achievements, editable, PDF &amp; DOCX export.</p>
      </div>

      <CoverLettersIndexClient
        resumes={resumes.map((r) => ({ id: r.id, title: r.title, content: r.content }))}
        existingCount={(letters ?? []).length}
      />

      {(letters ?? []).length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300">
          <p className="font-semibold text-slate-900 dark:text-white">No cover letters yet</p>
          <p className="mt-1">Pick one of your resumes above to build a fact-locked draft in seconds — 0 AI credits used by our rule-based builder.</p>
          {resumes.length === 0 ? <Link href="/app/new" className="mt-3 inline-block font-semibold text-[#1D4ED8] underline">Create a resume first</Link> : null}
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {(letters ?? []).map((l) => (
            <Link key={l.id} href={`/app/cover-letters/${l.id}`} className="block rounded-xl border border-slate-200 bg-white p-4 shadow-sm transition hover:border-[#1D4ED8] dark:border-slate-800 dark:bg-slate-900">
              <p className="font-semibold text-slate-900 dark:text-white">{l.title}</p>
              <p className="mt-1 text-xs text-slate-500">{l.role_title || 'Role not specified'} {l.company ? `at ${l.company}` : ''} · {l.tone} tone</p>
              <p className="mt-2 line-clamp-3 text-xs text-slate-600 dark:text-slate-300">{String(l.content).slice(0, 200)}</p>
              <p className="mt-3 text-[11px] text-slate-400">Updated {formatDateTime(l.updated_at)}</p>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
