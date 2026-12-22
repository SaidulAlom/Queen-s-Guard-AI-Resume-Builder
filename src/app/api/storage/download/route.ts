import { getStorageAdapter, verifyLocalStorageToken } from '@/lib/storage/adapter';
import { getRequestId } from '@/lib/api';

export const dynamic = 'force-dynamic';

function guessMime(name: string): string {
  const lower = name.toLowerCase();
  if (lower.endsWith('.pdf')) return 'application/pdf';
  if (lower.endsWith('.docx')) return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  if (lower.endsWith('.json')) return 'application/json';
  return 'application/octet-stream';
}

export async function GET(request: Request) {
  const requestId = getRequestId(request);
  const url = new URL(request.url);
  const token = url.searchParams.get('token') ?? '';
  let verified: { bucket: 'resume-imports' | 'exports' | 'invoices'; path: string; name?: string };
  try {
    verified = verifyLocalStorageToken(token);
  } catch (err) {
    const expired = err instanceof Error && err.message === 'EXPIRED_LINK';
    const status = expired ? 410 : 403;
    const msg = expired
      ? 'This download link has expired (links last 10 minutes). Sign in and export again from your dashboard for a fresh link.'
      : 'This download link is invalid. Please request a fresh link while signed in.';
    return new Response(
      `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${expired ? 'Link expired' : 'Link invalid'}</title></head><body style="font-family:system-ui,sans-serif;background:#F8FAFC;color:#0F172A;padding:32px;"><main style="max-width:480px;margin:40px auto;background:#fff;padding:24px;border-radius:8px;border:1px solid #E2E8F0;"><h1 style="font-size:20px;">${expired ? 'Download link expired' : 'Download link invalid'}</h1><p style="line-height:1.6;">${msg}</p><a href="/app/billing" style="color:#1D4ED8;">Go to my billing &amp; downloads</a> · <a href="/app" style="color:#1D4ED8;">My resumes</a><p style="font-size:11px;color:#64748B;">Reference: ${requestId}</p></main></body></html>`,
      { status, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } },
    );
  }

  try {
    const adapter = getStorageAdapter();
    const buf = await adapter.get(verified.bucket, verified.path);
    if (!buf) {
      return new Response('File no longer available. Please export again from your dashboard.', { status: 404, headers: { 'content-type': 'text/plain', 'cache-control': 'no-store' } });
    }
    const filename = (verified.name || verified.path.split('/').pop() || 'download.pdf').replace(/[^A-Za-z0-9._-]/g, '_');
    const arr = new Uint8Array(buf.byteLength);
    arr.set(buf);
    return new Response(arr, {
      status: 200,
      headers: {
        'content-type': guessMime(filename),
        'content-disposition': `attachment; filename="${filename}"`,
        'cache-control': 'private, no-store',
        'x-content-type-options': 'nosniff',
        'x-request-id': requestId,
      },
    });
  } catch {
    return new Response('Could not fetch this file.', { status: 500, headers: { 'cache-control': 'no-store' } });
  }
}
