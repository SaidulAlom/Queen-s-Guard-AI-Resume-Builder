import { createServerSupabaseClient } from '@/lib/supabase/server';
import { ApiError, getClientIp, getRequestId, jsonError, jsonOk } from '@/lib/api';
import { createAdminSupabaseClient } from '@/lib/supabase/server';
import { sha256Hex } from '@/lib/security/crypto';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const requestId = getRequestId(request);
  try {
    const sb = await createServerSupabaseClient();
    const existing = await sb.auth.getUser();
    if (existing.data.user) {
      const admin = createAdminSupabaseClient();
      await admin.from('profiles').update({ updated_at: new Date().toISOString() }).eq('user_id', existing.data.user.id);
      return jsonOk({ userId: existing.data.user.id, isAnonymous: Boolean(existing.data.user.is_anonymous) });
    }

    const ipHash = sha256Hex(`ip:${getClientIp(request)}`);
    const admin = createAdminSupabaseClient();
    const { data: allowed } = await admin.rpc('check_rate_limit', { p_key_hash: `guest-ip:${ipHash}`, p_limit: 15, p_window_seconds: 3600 });
    if (allowed === false) {
      throw new ApiError('RATE_LIMITED', 'Too many guest sessions started from this network right now. Please sign in with email or try again shortly.', 429);
    }

    const { data, error } = await sb.auth.signInAnonymously();
    if (error || !data.user) {
      throw new ApiError('GUEST_UNAVAILABLE', 'Could not start a guest session right now. You can still edit on this device without an account.', 503);
    }
    return jsonOk({ userId: data.user.id, isAnonymous: true });
  } catch (err) {
    return jsonError(err, requestId);
  }
}
