import { createHmac, randomBytes, timingSafeEqual, createHash } from 'node:crypto';
import { getServerEnv } from '@/lib/env';

export function newRequestId(): string {
  return randomBytes(12).toString('hex');
}

export function hmacSha256Hex(value: string, secret: string): string {
  return createHmac('sha256', secret).update(value).digest('hex');
}

export function safeCompareHex(expectedHex: string, actualHex: string): boolean {
  try {
    const cleanA = expectedHex.trim().toLowerCase();
    const cleanB = actualHex.trim().toLowerCase();
    if (!/^[0-9a-f]+$/.test(cleanA) || !/^[0-9a-f]+$/.test(cleanB) || cleanA.length !== cleanB.length) return false;
    const a = Buffer.from(cleanA, 'hex');
    const b = Buffer.from(cleanB, 'hex');
    return a.length === b.length && timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

export function sha256Hex(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

export function hashIp(ip: string): string {
  return hmacSha256Hex(ip, getServerEnv().rateLimitHashSalt).slice(0, 48);
}

export function hashWithSalt(value: string, purpose: string): string {
  return hmacSha256Hex(`${purpose}:${value}`, getServerEnv().rateLimitHashSalt).slice(0, 56);
}
