import { getCurrentUser } from '@/lib/auth';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { getTemplatesFromDb } from '@/lib/settings';
import { mapResumeDbRows } from '@/lib/server-resumes';
import type { ResumeDatabaseRow } from '@/features/templates/types';
import type { ResumeFlow } from '@/features/resume/schema';
import { DashboardClient } from '@/components/dashboard/dashboard-client';

export const dynamic = 'force-dynamic';

export const metadata = { title: 'My resumes' };

export default async function DashboardPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const user = await getCurrentUser();
  let resumes: Awaited<ReturnType<typeof mapResumeDbRows>> = [];
  let deleted: Array<{ id: string; title: string; deletedAt: string }> = [];

  if (user) {
    try {
      const sb = await createServerSupabaseClient();
      const { data } = await sb
        .from('resumes')
        .select('*, resume_templates(slug, name, tier, class)')
        .eq('user_id', user.id)
        .order('updated_at', { ascending: false })
        .limit(100);
      const activeRows = ((data ?? []) as unknown as ResumeDatabaseRow[]).filter((r) => !r.deleted_at);
      resumes = await mapResumeDbRows(activeRows);
      deleted = ((data ?? []) as unknown as Array<{ id: string; title: string; deleted_at: string | null }>)
        .filter((r) => Boolean(r.deleted_at))
        .map((r) => ({ id: r.id, title: r.title, deletedAt: r.deleted_at! }));
    } catch { /* local mode */ }
  }

  const templates = (await getTemplatesFromDb(false)).map((t) => ({
    slug: t.slug, name: t.name, class: t.class, tier: t.tier, active: t.active, tagline: t.tagline,
  }));

  const flowRaw = typeof sp.flow === 'string' ? sp.flow : 'general';
  const initialFlow: ResumeFlow = flowRaw === 'fresher' || flowRaw === 'experienced' || flowRaw === 'career_switch' ? flowRaw : 'general';

  return (
    <DashboardClient
      initialResumes={resumes}
      initialDeleted={deleted}
      templates={templates}
      user={user ? { id: user.id, isAnonymous: user.isAnonymous, email: user.email, emailVerified: user.emailVerified, name: user.name } : null}
      openImportInitially={sp.import === '1'}
      initialFlow={initialFlow}
    />
  );
}
