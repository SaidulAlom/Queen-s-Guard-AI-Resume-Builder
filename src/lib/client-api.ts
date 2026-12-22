export class ClientApiError extends Error {
  status: number;
  code: string;
  requestId?: string;
  details?: unknown;

  constructor(message: string, status: number, code: string, details?: unknown, requestId?: string) {
    super(message);
    this.name = 'ClientApiError';
    this.status = status;
    this.code = code;
    this.details = details;
    this.requestId = requestId;
  }
}

export async function apiFetch<T = unknown>(url: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body && !(init.body instanceof FormData) && !headers.has('content-type')) {
    headers.set('content-type', 'application/json');
  }
  const res = await fetch(url, { ...init, headers, credentials: 'same-origin' });
  const contentType = res.headers.get('content-type') || '';
  const payload = contentType.includes('application/json') ? await res.json().catch(() => null) : null;
  if (!res.ok) {
    const errObj = payload && typeof payload === 'object' && 'error' in payload ? (payload as { error: { message?: string; code?: string; details?: unknown; requestId?: string } }).error : null;
    throw new ClientApiError(
      errObj?.message || `Request failed (${res.status}). Please try again.`,
      res.status,
      errObj?.code || `HTTP_${res.status}`,
      errObj?.details,
      errObj?.requestId,
    );
  }
  return (payload ?? (await res.text())) as T;
}

export function newIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID();
  return `idem-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}
