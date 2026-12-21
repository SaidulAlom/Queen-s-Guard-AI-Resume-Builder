import 'server-only';
import { createAdminSupabaseClient } from '@/lib/supabase/server';
import { hashWithSalt } from '@/lib/security/crypto';

export async function checkDbRateLimit(bucketKey: string, limit: number, windowSeconds: number): Promise<{ allowed: boolean }> {
  try {
    const admin = createAdminSupabaseClient();
    const keyHash = hashWithSalt(bucketKey, 'rate-limit');
    const { data, error } = await admin.rpc('check_rate_limit', {
      p_key_hash: keyHash,
      p_limit: limit,
      p_window_seconds: windowSeconds,
    });
    if (error) {
      console.error('rate_limit_rpc_failed', error.code);
      // Fail closed on AI/auth-sensitive buckets, open only for non-sensitive public lookups.
      return { allowed: false };
    }
    return { allowed: Boolean(data) };
  } catch {
    return { allowed: false };
  }
}
