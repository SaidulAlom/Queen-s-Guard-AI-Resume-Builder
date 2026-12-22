import { z } from 'zod';
import { requireUser } from '@/lib/auth';
import { ApiError, getRequestId, jsonError, jsonOk } from '@/lib/api';
import { createServerSupabaseClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const requestId = getRequestId(request);
  try {
    const user = await requireUser({ allowAnonymous: false });
    const id = new URL(request.url).searchParams.get('orderId') || '';
    if (!z.string().uuid().safeParse(id).success) throw new ApiError('INVALID_ORDER_ID', 'Provide a valid orderId.', 422);
    const sb = await createServerSupabaseClient();
    const { data, error } = await sb
      .from('orders')
      .select('id, status, amount_paise, subtotal_paise, discount_paise, currency, paid_at, checkout_kind, access_days, created_at, plan_id, plans(name, code)')
      .eq('id', id)
      .eq('user_id', user.id)
      .maybeSingle();
    if (error) throw error;
    if (!data) throw new ApiError('ORDER_NOT_FOUND', 'Order not found.', 404);
    const planName = ((data as unknown as { plans?: { name?: string } }).plans?.name) || 'Plan';
    return jsonOk({
      order: {
        id: data.id,
        status: data.status,
        amountPaise: data.amount_paise,
        subtotalPaise: data.subtotal_paise,
        discountPaise: data.discount_paise,
        currency: data.currency,
        paidAt: data.paid_at,
        checkoutKind: data.checkout_kind,
        planName,
        createdAt: data.created_at,
      },
      paid: data.status === 'paid' || data.status === 'partially_refunded',
      message: data.status === 'paid' || data.status === 'partially_refunded' ? 'Payment confirmed — your purchases are active.' : data.status === 'failed' ? 'This payment failed and nothing was activated.' : 'Waiting for confirmed payment from our payment gateway…',
    });
  } catch (err) {
    return jsonError(err, requestId);
  }
}
