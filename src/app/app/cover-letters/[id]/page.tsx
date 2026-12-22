import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getCurrentUser } from '@/lib/auth';
import { createAdminSupabaseClient, createServerSupabaseClient } from '@/lib/supabase/server';
import { mapResumeDbRows } from '@/lib/server-resumes';
import type { ResumeDatabaseRow } from '@/features/templates/types';
import { CoverLetterStudio } from '@/components/cover-letter/studio';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Edit cover letter' };

export default async function CoverLetterDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await getCurrentUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(`/app/cover-letters/${id}`)}`);

  const admin = createAdminSupabaseClient();
  const { data: letter } = await admin.from('cover_letters')
    .select('id, title, company, role_title, tone, resume_id, content, fact_ids, version')
    .eq('id', id).eq('user_id', user.id).maybeSingle();

  if (!letter) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
        <h1 className="text-xl font-bold">Cover letter not found</h1>
        <p className="mt-2 text-sm text-slate-600">It does not exist in your account.</p>
        <Link href="/app/cover-letters" className="mt-3 inline-block font-semibold text-[#1D4ED8] underline">Back to cover letters</Link>
      </div>
    );
  }

  const sb = await createServerSupabaseClient();
  const { data: rows } = await sb.from('resumes').select('*, resume_templates(slug, name, tier, class)').eq('user_id', user.id).is('deleted_at', null).order('updated_at', { ascending: false }).limit(50);
  const resumes = await mapResumeDbRows((rows ?? []) as unknown as ResumeDatabaseRow[]);

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <Link href="/app/cover-letters" className="text-sm font-medium text-[#1D4ED8] hover:underline">← All cover letters</Link>
      </div>
      <CoverLetterStudio
        letter={{
          id: letter.id as string,
          title: letter.title as string,
          company: (letter.company as string) || '',
          roleTitle: (letter.role_title as string) || '',
          tone: (letter.tone as 'formal' | 'friendly' | 'confident' | 'concise') || 'formal',
          resumeId: (letter.resume_id as string | null) ?? null,
          content: letter.content as string,
          factIds: (letter.fact_ids as string[]) || [],
        }}
        resumes={resumes.map((r) => ({ id: r.id, title: r.title, content: r.content }))}
      />
    </div>
  );
}
