import { z } from 'zod';
import { requireUser } from '@/lib/auth';
import { ApiError, getRequestId, jsonError, jsonOk, parseJsonBody } from '@/lib/api';
import { createAdminSupabaseClient } from '@/lib/supabase/server';
import { verifyOrderPaymentSignature, verifySubscriptionPaymentSignature } from '@/lib/billing/payment-policy';
import { getServerEnv } from '@/lib/env';
import { getRazorpayInstance } from '@/lib/billing/checkout';

export const dynamic = 'force-dynamic';

const schema = z.object({
  orderId: z.string().uuid().optional(),
  subscriptionId: z.string().uuid().optional(),
  razorpayOrderId: z.string().trim().min(4).max(120).optional(),
  razorpaySubscriptionId: z.string().trim().min(4).max(120).optional(),
  razorpayPaymentId: z.string().trim().min(4).max(120),
  razorpaySignature: z.string().trim().min(16).max(256),
});

/**
 * Verifies Razorpay checkout callback HMAC, then performs a SERVER-SIDE status fetch from Razorpay
 * (or records callback for webhook confirmation). Never grants entitlements from callback fields alone.
 */
export async function POST(request: Request) {
  const requestId = getRequestId(request);
  try {
    const user = await requireUser({ allowAnonymous: false });
    const body = await parseJsonBody(request, schema);
    const env = getServerEnv();
    if (!env.razorpayKeySecret) {
      throw new ApiError('PAYMENT_PROVIDER_NOT_CONFIGURED', 'Live Razorpay signature verification is not configured on this server.', 503);
    }
    const admin = createAdminSupabaseClient();
    const instance = getRazorpayInstance()!;

    if (body.orderId) {
      const { data: order } = await admin.from('orders').select('id, user_id, amount_paise, currency, status, razorpay_order_id').eq('id', body.orderId).eq('user_id', user.id).maybeSingle();
      if (!order) throw new ApiError('ORDER_NOT_FOUND', 'We could not find that order in your account.', 404);
      const expectedOrderId = order.razorpay_order_id;
      if (!expectedOrderId || body.razorpayOrderId !== expectedOrderId) {
        throw new ApiError('ORDER_ID_MISMATCH', 'Callback order ID does not match your order.', 400);
      }
      if (!verifyOrderPaymentSignature({
        razorpayOrderId: expectedOrderId,
        razorpayPaymentId: body.razorpayPaymentId,
        signature: body.razorpaySignature,
      }, env.razorpayKeySecret)) {
        throw new ApiError('SIGNATURE_INVALID', 'Payment signature could not be verified.', 400);
      }

      if (order.status === 'paid' || order.status === 'partially_refunded') {
        return jsonOk({ status: 'paid', message: 'Your payment is already confirmed. Your downloads are unlocked.' });
      }

      // Server-side status fetch from Razorpay (never trust callback status string).
      const p = (await instance.payments.fetch(body.razorpayPaymentId)) as unknown as { status?: string; amount?: number; currency?: string; order_id?: string; method?: string; created_at?: number };
      if (p.order_id !== expectedOrderId || Number(p.amount) !== order.amount_paise) {
        throw new ApiError('PAYMENT_AMOUNT_MISMATCH', 'Gateway payment details did not match our order amount.', 400);
      }
      if (p.status === 'captured') {
        const { error: rpcErr } = await admin.rpc('apply_payment_capture', {
          p_razorpay_payment_id: body.razorpayPaymentId,
          p_amount_paise: Number(p.amount),
          p_currency: p.currency || order.currency || 'INR',
          p_method: p.method || null,
          p_razorpay_order_id: expectedOrderId,
          p_gateway_created_at: p.created_at ? new Date(p.created_at * 1000).toISOString() : new Date().toISOString(),
          p_is_test: false,
          p_status: 'captured',
          p_order_id: order.id,
        });
        if (rpcErr) throw new Error(String(rpcErr.message).slice(0, 150));
        return jsonOk({ status: 'paid', message: 'Payment confirmed with Razorpay! Your plan is active.' });
      }

      await admin.from('orders').update({ status: 'attempted', updated_at: new Date().toISOString() }).eq('id', order.id).eq('status', 'created');
      await admin.from('jobs').insert({
        type: 'reconcile_order',
        payload: { orderId: order.id },
        dedupe_key: `reconcile-order:${order.id}:${body.razorpayPaymentId}`,
        priority: 5,
      }).select('id').maybeSingle().then(() => undefined, () => undefined);

      return jsonOk({ status: 'confirming', message: 'Signature verified. Your bank/gateway is finishing capture — we will unlock access automatically once capture is confirmed (usually under 60 seconds). Your order page keeps checking.' });
    }

    if (body.subscriptionId && body.razorpaySubscriptionId) {
      const { data: sub } = await admin.from('subscriptions').select('id, user_id, razorpay_subscription_id').eq('id', body.subscriptionId).eq('user_id', user.id).maybeSingle();
      if (!sub || sub.razorpay_subscription_id !== body.razorpaySubscriptionId) throw new ApiError('SUBSCRIPTION_NOT_FOUND', 'Subscription not found.', 404);
      if (!verifySubscriptionPaymentSignature({ razorpaySubscriptionId: body.razorpaySubscriptionId, razorpayPaymentId: body.razorpayPaymentId, signature: body.razorpaySignature }, env.razorpayKeySecret)) {
        throw new ApiError('SIGNATURE_INVALID', 'Subscription signature could not be verified.', 400);
      }
      await admin.from('subscriptions').update({ status: 'authenticated' }).eq('id', sub.id);
      return jsonOk({ status: 'confirming', message: 'Mandate authorised! Access activates as soon as Razorpay sends the signed activation/charge webhook.' });
    }

    throw new ApiError('ORDER_REQUIRED', 'Provide an orderId or subscriptionId.', 422);
  } catch (err) {
    return jsonError(err, requestId);
  }
}
