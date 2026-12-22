import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getCurrentUser } from '@/lib/auth';
import { getOwnedResumeWithMeta } from '@/lib/server-resumes';
import { getTemplatesFromDb } from '@/lib/settings';
import { userEntitlementFlags } from '@/lib/server-resumes';
import { ResumeEditor } from '@/components/builder/resume-editor';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Edit resume' };

export default async function EditResumePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { id } = await params;
  const sp = await searchParams;
  const user = await getCurrentUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(`/app/resumes/${id}/edit`)}`);

  const [resume, templates, tailoring] = await Promise.all([
    getOwnedResumeWithMeta(user.id, id).catch(() => null),
    getTemplatesFromDb(false),
userEntitlementFlags(user.id, id).then((e) => e.tailoring).catch(() => false),
  ]);

  if (!resume) {
    return (
      <div className="mx-auto max-w-lg rounded-xl border border-slate-200 bg-white p-6 text-center dark:border-slate-800 dark:bg-slate-900">
        <h1 className="text-xl font-bold">Resume not found</h1>
        <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">It may have been deleted or belongs to another account. If you deleted it within the last 7 days, restore it from your dashboard.</p>
        <div className="mt-4 flex justify-center gap-3">
          <Link href="/app" className="rounded-lg bg-[#1D4ED8] px-4 py-2 text-sm font-semibold text-white">Back to my resumes</Link>
        </div>
      </div>
    );
  }

  const tabRaw = typeof sp.tab === 'string' ? sp.tab : 'content';
  const initialTab = tabRaw === 'design' || tabRaw === 'analyze' || tabRaw === 'tailor' || tabRaw === 'export' ? tabRaw : 'content';
  const section = typeof sp.section === 'string' ? sp.section : null;

  return (
    <ResumeEditor
      initialResume={resume}
      templates={templates.map((t) => ({ slug: t.slug, name: t.name, class: t.class, tier: t.tier, active: t.active, tagline: t.tagline }))}
      initialFlow="general"
      initialTemplateSlug={resume.templateSlug}
      initialTab={initialTab}
      initialSection={section}
      tailoringEntitled={tailoring}
    />
  );
}
