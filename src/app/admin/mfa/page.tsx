import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { getCurrentUser } from '@/lib/auth';
import { createAdminSupabaseClient } from '@/lib/supabase/server';
import { AdminMfaPanel } from '@/components/admin/mfa-panel';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Admin two-factor setup', robots: { index: false, follow: false } };

export default async function AdminMfaPage() {
  const user = await getCurrentUser();
  if (!user || user.isAnonymous) redirect('/login?next=/admin/mfa');
  const { data } = await createAdminSupabaseClient().from('user_roles').select('role').eq('user_id', user.id).eq('role', 'admin');
  return <AdminMfaPanel hasAdminRole={Boolean(data && data.length > 0)} />;
}
