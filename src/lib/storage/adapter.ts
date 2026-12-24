import 'server-only';
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { createAdminSupabaseClient } from '@/lib/supabase/server';
import { getServerEnv } from '@/lib/env';

export type StorageBucket = 'resume-imports' | 'exports' | 'invoices';
export const STORAGE_BUCKETS: StorageBucket[] = ['resume-imports', 'exports', 'invoices'];

export interface StoredObject {
  bucket: StorageBucket;
  path: string;
  size: number;
}

export interface StorageAdapter {
  mode: 'local-private' | 'supabase';
  put(input: { bucket: StorageBucket; path: string; data: Buffer | Uint8Array; contentType: string }): Promise<StoredObject>;
  get(bucket: StorageBucket, objectPath: string): Promise<Buffer | null>;
  remove(bucket: StorageBucket, objectPaths: string[]): Promise<void>;
  signedUrl(bucket: StorageBucket, objectPath: string, ttlSeconds?: number, downloadFileName?: string): Promise<string>;
}

function sanitizeSegments(bucket: string, objectPath: string): string[] {
  if (!STORAGE_BUCKETS.includes(bucket as StorageBucket)) throw new Error('Invalid private storage bucket.');
  const parts = objectPath.split('/').filter(Boolean);
  for (const part of parts) {
    if (!/^[A-Za-z0-9._-]{1,200}$/.test(part) || part === '.' || part === '..') throw new Error('Unsafe storage path segment.');
  }
  if (!parts.length) throw new Error('Empty storage object path.');
  return parts;
}

function localRoot(): string {
  const env = getServerEnv();
  return path.resolve(/*turbopackIgnore: true*/ process.cwd(), env.localPrivateDir);
}

function signPayload(payloadB64: string, secret: string): string {
  return crypto.createHmac('sha256', secret).update(payloadB64).digest('base64url');
}

export function signLocalStorageToken(bucket: StorageBucket, objectPath: string, ttlSeconds: number, downloadFileName?: string): string {
  const secret = getServerEnv().localStorageSigningSecret;
  if (!secret) throw new Error('LOCAL_STORAGE_SIGNING_SECRET is not configured.');
  const body = Buffer.from(JSON.stringify({
    b: bucket,
    p: objectPath,
    exp: Math.floor(Date.now() / 1000) + ttlSeconds,
    ...(downloadFileName ? { n: downloadFileName.slice(0, 180) } : {}),
  }), 'utf8').toString('base64url');
  return `${body}.${signPayload(body, secret)}`;
}

export function verifyLocalStorageToken(token: string): { bucket: StorageBucket; path: string; name?: string } {
  const [body, sig] = token.split('.');
  if (!body || !sig) throw new Error('Invalid signed file link.');
  const secret = getServerEnv().localStorageSigningSecret;
  if (!secret) throw new Error('LOCAL_STORAGE_SIGNING_SECRET is not configured.');
  const expected = signPayload(body, secret);
  if (Buffer.byteLength(sig) !== Buffer.byteLength(expected)) throw new Error('Invalid signature.');
  if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) throw new Error('Invalid signature.');
  const parsed = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as { b: string; p: string; exp: number; n?: string };
  if (parsed.exp < Math.floor(Date.now() / 1000)) throw new Error('EXPIRED_LINK');
  const parts = sanitizeSegments(parsed.b, parsed.p);
  return { bucket: parsed.b as StorageBucket, path: parts.join('/'), ...(parsed.n ? { name: parsed.n } : {}) };
}

function localPathFor(bucket: StorageBucket, objectPath: string): string {
  const parts = sanitizeSegments(bucket, objectPath);
  const root = localRoot();
  const full = path.resolve(/*turbopackIgnore: true*/ root, bucket, ...parts);
  if (!full.startsWith(root + path.sep)) throw new Error('Path escapes storage root.');
  return full;
}

const localPrivateAdapter: StorageAdapter = {
  mode: 'local-private',
  async put({ bucket, path: objectPath, data, contentType }) {
    void contentType;
    const target = localPathFor(bucket, objectPath);
    await fs.mkdir(path.dirname(target), { recursive: true, mode: 0o700 });
    const buf = Buffer.from(data);
    await fs.writeFile(target, buf, { mode: 0o600 });
    return { bucket, path: objectPath, size: buf.byteLength };
  },
  async get(bucket, objectPath) {
    try {
      return await fs.readFile(localPathFor(bucket, objectPath));
    } catch {
      return null;
    }
  },
  async remove(bucket, objectPaths) {
    for (const p of objectPaths) {
      try {
        await fs.unlink(localPathFor(bucket, p));
      } catch {
        // already absent
      }
    }
  },
  async signedUrl(bucket, objectPath, ttlSeconds = 600, downloadFileName) {
    return `/api/storage/download?token=${encodeURIComponent(signLocalStorageToken(bucket, objectPath, ttlSeconds, downloadFileName))}`;
  },
};

const supabaseAdapter: StorageAdapter = {
  mode: 'supabase',
  async put({ bucket, path: objectPath, data, contentType }) {
    const admin = createAdminSupabaseClient();
    const { error } = await admin.storage.from(bucket).upload(objectPath, data, { contentType, upsert: false });
    if (error) throw new Error(`Storage upload failed: ${error.message}`);
    return { bucket, path: objectPath, size: data.byteLength };
  },
  async get(bucket, objectPath) {
    const admin = createAdminSupabaseClient();
    const { data, error } = await admin.storage.from(bucket).download(objectPath);
    if (error || !data) return null;
    return Buffer.from(await data.arrayBuffer());
  },
  async remove(bucket, objectPaths) {
    if (!objectPaths.length) return;
    const admin = createAdminSupabaseClient();
    await admin.storage.from(bucket).remove(objectPaths);
  },
  async signedUrl(bucket, objectPath, ttlSeconds = 600, downloadFileName) {
    const admin = createAdminSupabaseClient();
    const { data, error } = await admin.storage
      .from(bucket)
      .createSignedUrl(objectPath, ttlSeconds, downloadFileName ? { download: downloadFileName } : undefined);
    if (error || !data?.signedUrl) throw new Error('Could not create a download link. Please try again.');
    // If Supabase URL is loopback and server is accessed through proxy, return relative public path where possible.
    return data.signedUrl;
  },
};

export function getStorageAdapter(): StorageAdapter {
  return getServerEnv().storageMode === 'supabase' ? supabaseAdapter : localPrivateAdapter;
}
