import type { Metadata } from 'next';
import { AuthShell } from '@/components/auth/auth-shell';
import { VerifyForm } from '@/components/auth/auth-forms';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Verify your email',
  robots: { index: false, follow: false },
};

export default async function VerifyPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const email = typeof sp.email === 'string' ? sp.email : '';
  return (
    <AuthShell
      title="Verify your email"
      description="Verification protects your purchases, invoices and account recovery. You can keep editing your resume without verifying yet."
    >
      <VerifyForm initialEmail={email} />
    </AuthShell>
  );
}
