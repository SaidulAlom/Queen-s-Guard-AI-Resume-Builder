import { z } from 'zod';
import crypto from 'node:crypto';
import { requireVerifiedEmailForPurchase } from '@/lib/auth';
import { ApiError, getRequestId, jsonError, jsonOk, parseJsonBody } from '@/lib/api';
import { createAdminSupabaseClient } from '@/lib/supabase/server';
import { isTestSimulatorAllowed } from '@/lib/billing/checkout';
import { processRawRazorpayWebhook } from '@/lib/billing/webhooks';
import { resolveWebhookSecret, localSimulatorSecret } from '@/lib/billing/checkout';
import { computeHmacHex } from '@/lib/billing/payment-policy';

export const dynamic = 'force-dynamic';

const schema = z.object({
  orderId: z.string().uuid(),
  scenario: z.enum(['success', 'fail']).default('success'),
});

/**
 * Clearly-labelled TEST PAYMENT SIMULATOR. Only enabled when Razorpay live keys are ABSENT.
 * Builds a real webhook JSON payload and sends it through the exact HMAC-verified webhook pipeline.
 */
export async function POST(request: Request) {
  const requestId = getRequestId(request);
  try {
    const user = await requireVerifiedEmailForPurchase();
    if (!isTestSimulatorAllowed()) {
      throw new ApiError('SIMULATOR_DISABLED', 'The test payment simulator is disabled because live Razorpay keys are configured. Use real Razorpay Checkout.', 403);
    }
    const body = await parseJsonBody(request, schema);
    const admin = createAdminSupabaseClient();
    const { data: order } = await admin
      .from('orders')
      .select('id, user_id, razorpay_order_id, amount_paise, currency, status')
      .eq('id', body.orderId)
      .eq('user_id', user.id)
      .maybeSingle();
    if (!order) throw new ApiError('ORDER_NOT_FOUND', 'We could not find that order.', 404);
    if (!order.razorpay_order_id || !String(order.razorpay_order_id).startsWith('order_SIM_')) {
      throw new ApiError('NOT_SIMULATOR_ORDER', 'That order belongs to live checkout, not the test simulator.', 400);
    }
    if (body.scenario === 'success' && (order.status === 'paid' || order.status === 'partially_refunded')) {
      return jsonOk({ status: 'paid', alreadyPaid: true, message: 'This test order was already paid — no duplicate activation happened.' });
    }

    const secret = resolveWebhookSecret()?.source === 'local_simulator' ? localSimulatorSecret() : null;
    if (!secret) {
      throw new ApiError('WEBHOOK_SECRET_NOT_CONFIGURED', 'Simulator webhook secret is not available on this server.', 503);
    }

    const epoch = Math.floor(Date.now() / 1000);
    const payId = `pay_SIM_${crypto.randomBytes(10).toString('hex')}`;
    const eventPayload = {
      test_simulator: true,
      event: body.scenario === 'success' ? 'payment.captured' : 'payment.failed',
      created_at: epoch,
      payload: {
        payment: {
          entity: {
            id: payId,
            entity: 'payment',
            amount: order.amount_paise,
            currency: order.currency || 'INR',
            status: body.scenario === 'success' ? 'captured' : 'failed',
            order_id: order.razorpay_order_id,
            method: 'upi',
            is_test: true,
            created_at: epoch,
          },
        },
      },
    };
    const raw = JSON.stringify(eventPayload);
    const sig = computeHmacHex(raw, secret);
    const res = await processRawRazorpayWebhook(raw, sig, `evt_sim_${crypto.randomBytes(6).toString('hex')}`);
    return jsonOk({ ...res.body, status: body.scenario === 'success' ? 'paid' : 'failed' });
  } catch (err) {
    return jsonError(err, requestId);
  }
}
