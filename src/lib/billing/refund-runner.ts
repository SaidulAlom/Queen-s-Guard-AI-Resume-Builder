import 'server-only';
import { createAdminSupabaseClient } from '@/lib/supabase/server';
import { createGatewayRefund } from '@/lib/billing/checkout';
import { formatPaiseInr } from '@/lib/billing/pricing';

/**
 * Executes a captured payment refund on the gateway and records it atomically via trusted RPC.
 * Duplicate charges are verified server-side (payment index > 0 among captured charges on the same order):
 *  - Verified duplicate charges refund ONLY that payment via record_duplicate_payment_refund, keeping original unlock.
 *  - All other refunds use apply_refund_result, which revokes order grants on full refund.
 */
export async function executeAutoRefundForPayment(
  paymentDbId: string,
  reasonLabel: string,
  opts?: { refundId?: string | null },
): Promise<{ ok: boolean; isTest?: boolean; reason?: string }> {
  const admin = createAdminSupabaseClient();
  const { data: payment } = await admin
    .from('payments')
    .select('id, order_id, user_id, razorpay_payment_id, amount_paise, refunded_amount_paise, status, is_test')
    .eq('id', paymentDbId)
    .maybeSingle();
  if (!payment) return { ok: false, reason: 'PAYMENT_NOT_FOUND' };

  const remaining = Math.max(0, payment.amount_paise - (payment.refunded_amount_paise || 0));
  if (remaining <= 0 || payment.status === 'refunded') return { ok: true, reason: 'ALREADY_FULLY_REFUNDED' };
  if (payment.status !== 'captured' && payment.status !== 'partially_refunded') return { ok: false, reason: 'PAYMENT_NOT_REFUNDABLE_STATUS' };

  // Never trust a reason label like "duplicate" on its own: verify on the server that this payment
  // is an extra capture on an order that already had a captured payment before it.
  let isDuplicateReason = false;
  if (payment.order_id) {
    const { data: paidOnOrder } = await admin
      .from('payments')
      .select('id, captured_at, created_at')
      .eq('order_id', payment.order_id)
      .in('status', ['captured', 'partially_refunded']);
    const sorted = (paidOnOrder ?? []).slice().sort((a, b) => {
      const ta = Date.parse(String(a.captured_at ?? a.created_at));
      const tb = Date.parse(String(b.captured_at ?? b.created_at));
      return ta - tb || String(a.id).localeCompare(String(b.id));
    });
    isDuplicateReason = sorted.findIndex((p) => String(p.id) === String(payment.id)) > 0;
  }

  const gateway = await createGatewayRefund({
    paymentDbId: payment.id,
    razorpayPaymentId: payment.razorpay_payment_id,
    amountPaise: remaining,
    reason: reasonLabel.slice(0, 180),
    isTestPayment: Boolean(payment.is_test),
  });

  if (isDuplicateReason) {
    const { error: dupErr } = await admin.rpc('record_duplicate_payment_refund', {
      p_payment_id: payment.id,
      p_razorpay_refund_id: gateway.razorpayRefundId,
      p_amount_paise: remaining,
      p_status: gateway.status,
    });
    if (dupErr) return { ok: false, reason: 'DUPLICATE_REFUND_RECORD_FAILED' };
  } else {
    let refId: string | null = opts?.refundId ?? null;
    if (!refId) {
      const { data: refExisting } = await admin.from('refunds').select('id')
        .eq('payment_id', payment.id).in('status', ['requested', 'approved', 'processing', 'failed'])
        .order('created_at', { ascending: false }).limit(1).maybeSingle();
      refId = refExisting?.id ?? null;
    }
    const { error: refErr } = await admin.rpc('apply_refund_result', {
      p_razorpay_refund_id: gateway.razorpayRefundId,
      p_razorpay_payment_id: payment.razorpay_payment_id,
      p_amount_paise: remaining,
      p_status: gateway.status,
      p_refund_id: refId,
      p_event_time: new Date().toISOString(),
    });
    if (refErr) return { ok: false, reason: 'REFUND_RECORD_FAILED' };
  }

  if (payment.user_id) {
    await admin.from('notifications').insert({
      user_id: payment.user_id,
      type: 'refund_processed',
      title: `Refund of ${formatPaiseInr(remaining)} issued`,
      body: gateway.isTest
        ? `A test refund of ${formatPaiseInr(remaining)} was processed in our local simulator (is_test=true; no real money moved).`
        : `A refund of ${formatPaiseInr(remaining)} has been issued to your payment method.`,
      href: '/app/billing',
    });
  }
  return { ok: true, isTest: gateway.isTest };
}
