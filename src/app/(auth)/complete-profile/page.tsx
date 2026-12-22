import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { AuthShell } from '@/components/auth/auth-shell';
import { CompleteProfileForm } from '@/components/auth/auth-forms';
import { getCurrentUser } from '@/lib/auth';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { safeNextPath } from '@/lib/utils';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'One quick confirmation',
  description: 'Confirm you are 18 or older to finish setting up your QueensGuard Resume AI account.',
  robots: { index: false, follow: false },
};

export default async function CompleteProfilePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const nextPath = safeNextPath(typeof sp.next === 'string' ? sp.next : '/app', '/app');
  const user = await getCurrentUser();
  if (!user) {
    redirect(`/login?next=${encodeURIComponent(nextPath)}`);
  }

  const sb = await createServerSupabaseClient();
  const { data: profile } = await sb
    .from('profiles')
    .select('age_confirmed')
    .eq('user_id', user.id)
    .maybeSingle();
  if (profile?.age_confirmed) {
    redirect(nextPath);
  }

  return (
    <AuthShell
      title="You're signed in — one quick confirmation"
      description="QueensGuard Resume AI is for people aged 18 and older. Confirm once to finish your account setup."
    >
      <CompleteProfileForm nextPath={nextPath} />
    </AuthShell>
  );
}
