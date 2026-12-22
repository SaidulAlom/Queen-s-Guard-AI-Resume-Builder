import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { AuthShell } from '@/components/auth/auth-shell';
import { LoginForm } from '@/components/auth/auth-forms';
import { Alert } from '@/components/ui/alert';
import { getCurrentUser } from '@/lib/auth';
import { safeNextPath } from '@/lib/utils';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Sign in',
  description: 'Sign in to QueensGuard.tech Resume AI to save and tailor your real resume.',
  alternates: { canonical: '/login' },
};

export default async function LoginPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const user = await getCurrentUser();
  const nextParam = typeof sp.next === 'string' ? sp.next : undefined;
  const nextPath = safeNextPath(nextParam, '/app');
  if (user && !user.isAnonymous) redirect(nextPath);

  return (
    <AuthShell
      title="Welcome back"
      description="Sign in to your resumes and cover letters. Editing for free never needs payment."
      footer={<>You can also keep working on this device without signing in — <Link href="/app" className="underline">open the local editor</Link>.</>}
    >
      {sp.auth === 'link_expired' ? (
        <Alert variant="warning" title="That link is invalid or expired" className="mb-4">
          Confirmation and sign-in links last 1 hour and work once. Try signing in below, or request a new link.
        </Alert>
      ) : null}
      {sp.auth === 'google_cancelled' ? (
        <Alert variant="info" className="mb-4">
          Google sign-in was cancelled. You can try Google again or sign in with your email below.
        </Alert>
      ) : null}
      {sp.auth === 'google_error' ? (
        <Alert variant="danger" title="Google sign-in didn't complete" className="mb-4">
          Please try Continue with Google once more, or sign in with your email and password below. If Google provider isn't enabled yet, email/password always works.
        </Alert>
      ) : null}
      <LoginForm nextPath={nextPath} googleEnabled={process.env.GOOGLE_OAUTH_ENABLED === 'true'} />
    </AuthShell>
  );
}
