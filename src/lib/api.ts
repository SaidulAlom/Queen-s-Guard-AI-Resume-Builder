import { NextResponse } from 'next/server';
import type { ZodType } from 'zod';

export interface ErrorPayload {
  error: {
    code: string;
    message: string;
    requestId: string;
    details?: unknown;
  };
}

export class ApiError extends Error {
  status: number;
  code: string;
  details?: unknown;
  constructor(code: string, message: string, status = 400, details?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

export function getRequestId(request: Request): string {
  const existing = request.headers.get('x-request-id');
  if (existing && /^[A-Za-z0-9_-]{6,80}$/.test(existing)) return existing;
  return crypto.randomUUID().replace(/-/g, '').slice(0, 20);
}

export function jsonOk<T>(data: T, init?: ResponseInit & { headers?: Record<string, string> }) {
  return NextResponse.json(data, { status: 200, ...init });
}

export function jsonError(error: unknown, fallbackRequestId?: string) {
  const requestId = fallbackRequestId ?? crypto.randomUUID().replace(/-/g, '').slice(0, 20);
  if (error instanceof ApiError) {
    const payload: ErrorPayload = {
      error: {
        code: error.code,
        message: error.message,
        requestId,
        ...(error.details !== undefined ? { details: error.details } : {}),
      },
    };
    return NextResponse.json(payload, { status: error.status, headers: { 'x-request-id': requestId } });
  }
  if (error && typeof error === 'object' && 'code' in error) {
    const e = error as { code?: string; message?: string; errcode?: string };
    const mapped = mapPostgresErrorCode(String(e.code ?? ''), e.message ?? '');
    if (mapped) return jsonError(mapped, requestId);
  }
  const msg = error instanceof Error ? error.message : '';
  // Never leak raw stack traces or SQL internals.
  void msg;
  return NextResponse.json(
    { error: { code: 'INTERNAL_ERROR', message: 'Something went wrong on our side. Please try again.', requestId } } satisfies ErrorPayload,
    { status: 500, headers: { 'x-request-id': requestId } },
  );
}

export function mapPostgresErrorCode(code: string, message: string): ApiError | null {
  if (code === '40001' || message.includes('VERSION_CONFLICT')) {
    return new ApiError('VERSION_CONFLICT', 'This resume changed elsewhere since your last save.', 409);
  }
  const known: Record<string, { code: string; message: string; status: number }> = {
    INSUFFICIENT_CREDITS: { code: 'INSUFFICIENT_CREDITS', message: 'Not enough AI credits in that pool. Upgrade or choose a smaller task.', status: 402 },
    RESUME_LIMIT_REACHED: { code: 'RESUME_LIMIT_REACHED', message: 'You have reached your plan’s active resume limit. Delete or restore one, or upgrade.', status: 402 },
    COUPON_INVALID: { code: 'COUPON_INVALID', message: 'That coupon code does not exist.', status: 422 },
    COUPON_EXPIRED_OR_INACTIVE: { code: 'COUPON_EXPIRED_OR_INACTIVE', message: 'That coupon is no longer active.', status: 422 },
    COUPON_MINIMUM_NOT_MET: { code: 'COUPON_MINIMUM_NOT_MET', message: 'This order does not meet the coupon minimum.', status: 422 },
    COUPON_NOT_APPLICABLE: { code: 'COUPON_NOT_APPLICABLE', message: 'That coupon cannot be used on this plan.', status: 422 },
    COUPON_LIMIT_REACHED: { code: 'COUPON_LIMIT_REACHED', message: 'That coupon limit has been reached.', status: 422 },
    ANOTHER_COUPON_APPLIED: { code: 'ANOTHER_COUPON_APPLIED', message: 'Another coupon is already applied to this order.', status: 422 },
    P0002: { code: 'NOT_FOUND', message: 'The requested record was not found.', status: 404 },
    '42501': { code: 'FORBIDDEN', message: 'You do not have permission to change this field.', status: 403 },
    '23505': { code: 'CONFLICT', message: 'This record already exists.', status: 409 },
  };
  const byUpperCode = known[code] ?? Object.values(known).find((k) => message.includes(k.code));
  if (byUpperCode) return new ApiError(byUpperCode.code, byUpperCode.message, byUpperCode.status);
  return null;
}

export async function parseJsonBody<T>(request: Request, schema: ZodType<T>, maxBytes = 1_500_000): Promise<T> {
  const contentLength = Number(request.headers.get('content-length') ?? '0');
  if (contentLength > maxBytes) throw new ApiError('PAYLOAD_TOO_LARGE', 'Request body is too large.', 413);
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    throw new ApiError('INVALID_JSON', 'Send a valid JSON body.', 422);
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    const field = first?.path.join('.') || 'body';
    throw new ApiError('INVALID_BODY', `${field}: ${first?.message ?? 'Invalid value'}`, 422, parsed.error.flatten());
  }
  return parsed.data;
}

export function requireIdempotencyKey(request: Request): string {
  const key = (request.headers.get('idempotency-key') ?? '').trim();
  if (key.length < 8 || key.length > 160 || !/^[A-Za-z0-9._:-]+$/.test(key)) {
    throw new ApiError('IDEMPOTENCY_KEY_REQUIRED', 'Provide an Idempotency-Key header (8–160 letters, digits or -_: .).', 422);
  }
  return key;
}

export function getClientIp(request: Request): string {
  const xff = request.headers.get('x-forwarded-for');
  if (xff) {
    const first = xff.split(',')[0]?.trim();
    if (first) return first;
  }
  return request.headers.get('x-real-ip')?.trim() || 'unknown';
}
