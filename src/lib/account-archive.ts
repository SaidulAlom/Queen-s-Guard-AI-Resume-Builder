import 'server-only';
import { createAdminSupabaseClient } from '@/lib/supabase/server';

export async function buildAccountArchive(userId: string, email: string | null) {
  const admin = createAdminSupabaseClient();
  const tables = [
    'profiles',
    'resumes',
    'cover_letters',
    'job_descriptions',
    'ats_reports',
    'uploads',
    'consents',
    'entitlements',
    'ai_credit_ledger',
    'subscriptions',
    'orders',
    'payments',
    'refunds',
    'invoices',
    'referrals',
    'support_tickets',
  ] as const;

  const sections: Record<string, unknown[]> = {};
  await Promise.all(
    tables.map(async (table) => {
      try {
        const col = table === 'referrals' ? 'referred_id' : 'user_id';
        const { data } = await admin.from(table).select('*').eq(col, userId).limit(2000);
        if (table === 'uploads') {
          sections[table] = (data ?? []).map((u: Record<string, unknown>) => ({ ...u, extracted_text: u.extracted_text ? '[omitted temporary extract text; included length noted]' : null }));
        } else {
          sections[table] = (data ?? []) as unknown[];
        }
      } catch {
        sections[table] = [];
      }
    }),
  );

  // Also include referral rows where the user is the referrer.
  try {
    const { data: given } = await admin.from('referrals').select('*').eq('referrer_id', userId);
    sections['referrals_referrer'] = given ?? [];
  } catch {
    sections['referrals_referrer'] = [];
  }

  return {
    schemaVersion: '1.0',
    exportedAt: new Date().toISOString(),
    accountUserId: userId,
    accountEmail: email,
    note: 'This is a self-service export of the personal data and content in your QueensGuard Resume AI account. Legally required minimal payment records are retained as described in our Privacy Policy.',
    data: sections,
  };
}
