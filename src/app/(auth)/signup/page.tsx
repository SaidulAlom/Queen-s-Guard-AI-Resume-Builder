import type { Metadata } from 'next';
import { AuthShell } from '@/components/auth/auth-shell';
import { SignupForm } from '@/components/auth/auth-forms';
import { getCurrentUser } from '@/lib/auth';
import { safeNextPath } from '@/lib/utils';
import { redirect } from 'next/navigation';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Create a free account',
  description: 'Create a free QueensGuard.tech Resume AI account (18+). Build and edit your resume for free, with honest pricing.',
  alternates: { canonical: '/signup' },
};

export default async function SignupPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const user = await getCurrentUser();
  const nextPath = safeNextPath(typeof sp.next === 'string' ? sp.next : '/app', '/app');
  if (user && !user.isAnonymous) redirect(nextPath);

  return (
    <AuthShell
      title="Create your free account"
      description="18+ only at launch. Free plan includes 1 cloud resume, free-tier PDF downloads and 15 AI credits once — never pre-ticked or auto-billed."
    >
      <SignupForm nextPath={nextPath} googleEnabled={process.env.GOOGLE_OAUTH_ENABLED === 'true'} />
    </AuthShell>
  );
}
