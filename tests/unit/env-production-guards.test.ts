import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import { getServerEnv, isStrictProductionEnv } from '@/lib/env';

const ENV_KEYS = [
  'VERCEL',
  'APP_RUNTIME_ENV',
  'SUPABASE_STORAGE_MODE',
  'RATE_LIMIT_HASH_SALT',
  'LOCAL_STORAGE_SIGNING_SECRET',
] as const;

const savedEnv = Object.fromEntries(ENV_KEYS.map((k) => [k, process.env[k]]));

afterEach(() => {
  for (const k of ENV_KEYS) {
    const v = savedEnv[k];
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
});

describe('getServerEnv production guards', () => {
  it('allows local-private and dev fallbacks in local/test runtime without Vercel', () => {
    delete process.env.VERCEL;
    process.env.APP_RUNTIME_ENV = 'test';
    delete process.env.SUPABASE_STORAGE_MODE;
    delete process.env.RATE_LIMIT_HASH_SALT;
    delete process.env.LOCAL_STORAGE_SIGNING_SECRET;

    expect(isStrictProductionEnv()).toBe(false);
    const env = getServerEnv();
    expect(env.storageMode).toBe('local-private');
    expect(env.rateLimitHashSalt).toBe('local-dev-rate-limit-salt');
    expect(env.localStorageSigningSecret).toBe('local-dev-only-storage-secret-change-me');
  });

  it('rejects local-private storage on Vercel even when APP_RUNTIME_ENV is test', () => {
    process.env.VERCEL = '1';
    process.env.APP_RUNTIME_ENV = 'test';
    process.env.SUPABASE_STORAGE_MODE = 'local-private';
    process.env.RATE_LIMIT_HASH_SALT = 'a-strong-random-salt-value-12345';

    expect(isStrictProductionEnv()).toBe(true);
    expect(() => getServerEnv()).toThrow(/SUPABASE_STORAGE_MODE/);
  });

  it('rejects unset SUPABASE_STORAGE_MODE in production runtime', () => {
    delete process.env.VERCEL;
    process.env.APP_RUNTIME_ENV = 'production';
    delete process.env.SUPABASE_STORAGE_MODE;
    process.env.RATE_LIMIT_HASH_SALT = 'a-strong-random-salt-value-12345';

    expect(() => getServerEnv()).toThrow(/SUPABASE_STORAGE_MODE/);
  });

  it('rejects missing, short, or placeholder RATE_LIMIT_HASH_SALT in production', () => {
    delete process.env.VERCEL;
    process.env.APP_RUNTIME_ENV = 'production';
    process.env.SUPABASE_STORAGE_MODE = 'supabase';

    delete process.env.RATE_LIMIT_HASH_SALT;
    expect(() => getServerEnv()).toThrow(/RATE_LIMIT_HASH_SALT/);

    process.env.RATE_LIMIT_HASH_SALT = 'too-short';
    expect(() => getServerEnv()).toThrow(/RATE_LIMIT_HASH_SALT/);

    process.env.RATE_LIMIT_HASH_SALT = 'replace-with-long-random-server-only-string';
    expect(() => getServerEnv()).toThrow(/RATE_LIMIT_HASH_SALT/);
  });

  it('passes in production with supabase storage and a strong salt, without weak local signing fallback', () => {
    process.env.VERCEL = '1';
    process.env.APP_RUNTIME_ENV = 'production';
    process.env.SUPABASE_STORAGE_MODE = 'supabase';
    process.env.RATE_LIMIT_HASH_SALT = 'prod-salt-9f8e7d6c5b4a3210-extra';
    delete process.env.LOCAL_STORAGE_SIGNING_SECRET;

    const env = getServerEnv();
    expect(env.storageMode).toBe('supabase');
    expect(env.rateLimitHashSalt).toBe('prod-salt-9f8e7d6c5b4a3210-extra');
    expect(env.localStorageSigningSecret).toBe('');
  });
});
