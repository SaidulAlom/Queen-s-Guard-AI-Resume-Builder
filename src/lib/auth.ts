import type { User } from '@supabase/supabase-js';
import { createAdminSupabaseClient, createServerSupabaseClient } from '@/lib/supabase/server';
import { ApiError } from '@/lib/api';
import { adminMfaRequired } from '@/lib/settings';

export interface AppUser {
  id: string;
  email: string | null;
  phone: string | null;
  isAnonymous: boolean;
  emailVerified: boolean;
  name: string;
  aal: string;
}

export function toAppUser(user: User): AppUser {
  const meta = (user.user_metadata ?? {}) as Record<string, unknown>;
  const name = typeof meta.full_name === 'string' && meta.full_name ? meta.full_name : typeof meta.name === 'string' ? meta.name : (user.email ? user.email.split('@')[0] ?? '' : '');
  return {
    id: user.id,
    email: user.email ?? null,
    phone: user.phone ?? null,
    isAnonymous: Boolean(user.is_anonymous),
    emailVerified: Boolean(user.email_confirmed_at),
    name,
    aal: (user as unknown as { aal?: string }).aal ?? 'aal1',
  };
}

export async function getCurrentUser(): Promise<AppUser | null> {
  try {
    const sb = await createServerSupabaseClient();
    const { data, error } = await sb.auth.getUser();
    if (error || !data.user) return null;
    const appUser = toAppUser(data.user);
    // GoTrue /user JSON does not include `aal`; decode it from the session JWT (local cookie decode, no extra network call).
    try {
      const { data: aalData } = await sb.auth.mfa.getAuthenticatorAssuranceLevel();
      if (aalData?.currentLevel) appUser.aal = aalData.currentLevel;
    } catch {
      // Default aal1 from toAppUser stands when no session JWT is readable.
    }
    return appUser;
  } catch {
    return null;
  }
}

export async function requireUser(options: { allowAnonymous?: boolean } = {}): Promise<AppUser> {
  const user = await getCurrentUser();
  if (!user) throw new ApiError('UNAUTHENTICATED', 'Please sign in to continue.', 401);
  if (!options.allowAnonymous && user.isAnonymous) {
    throw new ApiError('GUEST_UPGRADE_REQUIRED', 'Create a free account with your email to use this feature.', 403);
  }
  return user;
}

export async function requireVerifiedEmailForPurchase(): Promise<AppUser> {
  const user = await requireUser({ allowAnonymous: false });
  if (!user.email || !user.emailVerified) {
    throw new ApiError('EMAIL_VERIFICATION_REQUIRED', 'Verify your email address before buying a plan. Your drafts are safe.', 403);
  }
  return user;
}

export async function requireAdmin(options: { write?: boolean } = {}): Promise<AppUser> {
  const user = await getCurrentUser();
  if (!user) throw new ApiError('UNAUTHENTICATED', 'Sign in with an administrator account.', 401);
  const admin = createAdminSupabaseClient();
  const { data, error } = await admin.from('user_roles').select('role').eq('user_id', user.id).eq('role', 'admin');
  if (error || !data || data.length === 0) throw new ApiError('FORBIDDEN', 'Administrator access is required.', 403);

  if (await adminMfaRequired()) {
    const sb = await createServerSupabaseClient();
    const { data: aalData, error: aalErr } = await sb.auth.mfa.getAuthenticatorAssuranceLevel();
    const currentAal = !aalErr && aalData?.currentLevel ? aalData.currentLevel : 'aal1';
    const nextLevel = !aalErr ? aalData?.nextLevel : null;
    if (currentAal !== 'aal2') {
      throw new ApiError(
        'ADMIN_MFA_REQUIRED',
        nextLevel === 'aal2' ? 'Complete two-factor verification to open admin tools.' : 'Two-factor authentication setup is required for administrators.',
        403,
        { nextLevel, enrollRequired: nextLevel !== 'aal2' },
      );
    }
  }
  if (options.write) {
    // Write actions are explicitly audited at call sites with a mandatory reason where required.
  }
  return user;
}

export async function writeAuditLog(input: {
  actorId: string;
  actorType?: 'admin' | 'user' | 'system' | 'job';
  action: string;
  targetType?: string;
  targetId?: string;
  metadata?: Record<string, unknown>;
  requestId?: string;
  ipHash?: string;
}) {
  try {
    const admin = createAdminSupabaseClient();
    await admin.from('audit_logs').insert({
      actor_id: input.actorId,
      actor_type: input.actorType ?? 'admin',
      action: input.action,
      target_type: input.targetType ?? null,
      target_id: input.targetId ?? null,
      metadata: input.metadata ?? {},
      request_id: input.requestId ?? null,
      ip_hash: input.ipHash ?? null,
    });
  } catch (err) {
    console.error('audit_log_write_failed', err instanceof Error ? err.message : 'unknown');
  }
}
