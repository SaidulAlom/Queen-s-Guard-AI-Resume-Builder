import type { Metadata } from 'next';
import Link from 'next/link';
import { AuthShell } from '@/components/auth/auth-shell';
import { ResetPasswordForm } from '@/components/auth/auth-forms';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Set a new password',
  robots: { index: false, follow: false },
};

export default function ResetPasswordPage() {
  return (
    <AuthShell title="Choose a new password" description="Reset links last 1 hour and work once. Pick a password of at least 8 characters." footer={<Link href="/login" className="font-medium text-[#1D4ED8] hover:underline">Back to sign in</Link>}>
      <ResetPasswordForm />
    </AuthShell>
  );
}
