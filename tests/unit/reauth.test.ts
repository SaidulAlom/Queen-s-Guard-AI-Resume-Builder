import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const mocks = vi.hoisted(() => ({
  signInWithPassword: vi.fn(),
  createSsrClient: vi.fn(),
}));

vi.mock('@supabase/supabase-js', () => ({
  createClient: () => ({ auth: { signInWithPassword: mocks.signInWithPassword } }),
}));
vi.mock('@/lib/supabase/server', () => ({
  createServerSupabaseClient: mocks.createSsrClient,
}));
vi.mock('@/lib/env', () => ({
  getServerEnv: () => ({
    supabaseUrl: 'https://example.supabase.co',
    supabaseInternalUrl: 'https://example.supabase.co',
    supabaseAnonKey: 'anon-test-key',
  }),
}));

import { requireRecentReauth } from '@/lib/reauth';
import type { AppUser } from '@/lib/auth';

const baseUser: AppUser = {
  id: '11111111-2222-3333-4444-555555555555',
  email: 'owner@example.com',
  phone: null,
  name: 'Test Owner',
  isAnonymous: false,
  emailVerified: true,
  aal: 'aal1',
};

describe('requireRecentReauth security contract', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('accepts a valid password verified by Supabase Auth for the exact same user id', async () => {
    mocks.signInWithPassword.mockResolvedValueOnce({
      data: { user: { id: baseUser.id } },
      error: null,
    });
    await expect(requireRecentReauth(baseUser, { password: 'CorrectHorse9!' })).resolves.toBeUndefined();
    expect(mocks.signInWithPassword).toHaveBeenCalledWith({ email: baseUser.email, password: 'CorrectHorse9!' });
  });

  it('rejects wrong password with REAUTH_FAILED (403) and never falls back', async () => {
    mocks.signInWithPassword.mockResolvedValueOnce({
      data: { user: null },
      error: { message: 'Invalid login credentials' },
    });
    await expect(requireRecentReauth(baseUser, { password: 'wrong-password' })).rejects.toMatchObject({
      code: 'REAUTH_FAILED',
      status: 403,
    });
  });

  it('rejects an unverified cookie when Supabase Auth rejects the session and never calls getSession()', async () => {
    mocks.createSsrClient.mockResolvedValueOnce({
      auth: {
        getSession: async () => {
          throw new Error('security bug: getSession() must never be used for reauth');
        },
        getUser: async () => ({
          data: { user: null },
          error: { message: 'invalid JWT' },
        }),
      },
    });
    await expect(requireRecentReauth(baseUser)).rejects.toMatchObject({
      code: 'REAUTH_REQUIRED',
      status: 403,
    });
  });

  it('allows passwordless recency bypass only when getUser() verifies user id and last_sign_in_at < 10 min', async () => {
    const freshIso = new Date(Date.now() - 2 * 60 * 1000).toISOString();
    mocks.createSsrClient.mockResolvedValueOnce({
      auth: {
        getSession: async () => {
          throw new Error('security bug: getSession() must never be used for reauth');
        },
        getUser: async () => ({
          data: { user: { id: baseUser.id, last_sign_in_at: freshIso } },
          error: null,
        }),
      },
    });
    await expect(requireRecentReauth(baseUser)).resolves.toBeUndefined();

    // Valid session, but last sign-in was 25 minutes ago -> requires password.
    const staleIso = new Date(Date.now() - 25 * 60 * 1000).toISOString();
    mocks.createSsrClient.mockResolvedValueOnce({
      auth: {
        getSession: async () => {
          throw new Error('security bug: getSession() must never be used for reauth');
        },
        getUser: async () => ({
          data: { user: { id: baseUser.id, last_sign_in_at: staleIso } },
          error: null,
        }),
      },
    });
    await expect(requireRecentReauth(baseUser)).rejects.toMatchObject({
      code: 'REAUTH_REQUIRED',
      status: 403,
    });
  });
});
