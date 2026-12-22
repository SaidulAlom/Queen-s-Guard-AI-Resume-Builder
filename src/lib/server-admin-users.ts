import 'server-only';
import { createAdminSupabaseClient } from '@/lib/supabase/server';

export interface AdminUserSummary {
  id: string;
  name: string;
  email: string | null;
  status: string;
  createdAt: string;
  referralCode: string;
  lightCredits: number;
  deepCredits: number;
}

export interface ProfileUserRow {
  user_id: string;
  name: string | null;
  status: string | null;
  created_at: string;
  referral_code: string | null;
}

/**
 * Attaches real GoTrue email (batched via listUsers once — no N+1 API calls) and real ledger-summed
 * credit balances (matching public.credit_pool_balance = sum(delta)) for each profile row.
 */
export async function attachUserEmailsAndCredits(
  rows: ProfileUserRow[],
  adminClient?: ReturnType<typeof createAdminSupabaseClient>,
): Promise<AdminUserSummary[]> {
  const admin = adminClient ?? createAdminSupabaseClient();
  const byId = new Map<string, { email: string | null }>();
  if (rows.length > 0) {
    try {
      const { data } = await admin.auth.admin.listUsers({ page: 1, perPage: 1000 });
      for (const u of data?.users ?? []) byId.set(u.id, { email: u.email ?? null });
    } catch {
      // Fallback below for any user IDs not found in page 1
    }
    const missing = rows.filter((r) => !byId.has(r.user_id));
    for (const r of missing) {
      try {
        const { data } = await admin.auth.admin.getUserById(r.user_id);
        byId.set(r.user_id, { email: data?.user?.email ?? null });
      } catch {
        byId.set(r.user_id, { email: null });
      }
    }
  }

  const balances = new Map<string, { light: number; deep: number }>();
  const ids = [...new Set(rows.map((r) => r.user_id))];
  for (let i = 0; i < ids.length; i += 100) {
    const chunk = ids.slice(i, i + 100);
    const { data: ledger } = await admin.from('ai_credit_ledger').select('user_id, pool, delta').in('user_id', chunk).limit(50000);
    for (const l of ledger ?? []) {
      const uid = String(l.user_id);
      const entry = balances.get(uid) ?? { light: 0, deep: 0 };
      if (l.pool === 'light') entry.light += Number(l.delta) || 0;
      else if (l.pool === 'deep') entry.deep += Number(l.delta) || 0;
      balances.set(uid, entry);
    }
  }

  return rows.map((r) => {
    const bal = balances.get(r.user_id) ?? { light: 0, deep: 0 };
    return {
      id: r.user_id,
      name: r.name ?? '',
      email: byId.get(r.user_id)?.email ?? null,
      status: r.status ?? 'active',
      createdAt: r.created_at,
      referralCode: r.referral_code ?? '',
      lightCredits: bal.light,
      deepCredits: bal.deep,
    };
  });
}

export async function searchAdminUsers(rawQ: string): Promise<AdminUserSummary[]> {
  const admin = createAdminSupabaseClient();
  const q = rawQ.trim().slice(0, 200);
  const profileSelect = 'user_id, name, status, created_at, referral_code';
  if (!q) {
    const { data } = await admin.from('profiles').select(profileSelect).order('created_at', { ascending: false }).limit(30);
    return attachUserEmailsAndCredits((data ?? []) as ProfileUserRow[], admin);
  }

  // Strip PostgREST filter grammar characters so user input cannot inject extra OR filters.
  const cleanQ = q.replace(/[%_,"()\\]/g, '').trim();
  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(q);
  const filters: string[] = [];
  if (isUuid) filters.push(`user_id.eq.${q.toLowerCase()}`);
  if (cleanQ.length >= 1) {
    filters.push(`name.ilike.%${cleanQ}%`);
    filters.push(`referral_code.ilike.%${cleanQ}%`);
  }

  const found = new Map<string, ProfileUserRow>();
  if (filters.length > 0) {
    const { data } = await admin.from('profiles').select(profileSelect).or(filters.join(',')).limit(50);
    for (const r of (data ?? []) as ProfileUserRow[]) found.set(r.user_id, r);
  }

  if (q.includes('@')) {
    try {
      const page1 = await admin.auth.admin.listUsers({ page: 1, perPage: 1000 });
      const matchIds: string[] = [];
      for (const u of page1.data?.users ?? []) {
        if (u.email?.toLowerCase().includes(q.toLowerCase()) && !found.has(u.id)) matchIds.push(u.id);
        if (matchIds.length >= 50) break;
      }
      if (matchIds.length > 0) {
        const { data: profs } = await admin.from('profiles').select(profileSelect).in('user_id', matchIds);
        for (const r of (profs ?? []) as ProfileUserRow[]) found.set(r.user_id, r);
      }
    } catch {
      // Email search best effort if GoTrue admin endpoint fails; name/code results still returned.
    }
  }

  return attachUserEmailsAndCredits([...found.values()], admin);
}
