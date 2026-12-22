import { getRequestId } from '@/lib/api';
import { processRawRazorpayWebhook } from '@/lib/billing/webhooks';
import { jsonError, jsonOk } from '@/lib/api';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function POST(request: Request) {
  const requestId = getRequestId(request);
  try {
    const rawBody = await request.text(); // Must be raw body — never JSON.parse/re-stringify before HMAC!
    const signature = request.headers.get('x-razorpay-signature');
    const eventId = request.headers.get('x-razorpay-event-id');
    const res = await processRawRazorpayWebhook(rawBody, signature, eventId);
    return jsonOk(res.body, { status: res.status });
  } catch (err) {
    return jsonError(err, requestId);
  }
}
