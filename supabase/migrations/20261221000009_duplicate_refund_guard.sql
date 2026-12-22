-- Migration 09: record refunds of accidental SECOND charges on an already-paid order
-- without marking the original order refunded or revoking the user's paid entitlements.

CREATE OR REPLACE FUNCTION public.record_duplicate_payment_refund(
  p_payment_id uuid,
  p_razorpay_refund_id text,
  p_amount_paise integer,
  p_status text DEFAULT 'processed'
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_catalog'
AS $$
DECLARE
  v_payment public.payments%ROWTYPE;
  v_new_refunded integer;
BEGIN
  IF p_status NOT IN ('approved', 'processing', 'processed') THEN
    RAISE EXCEPTION 'INVALID_REFUND_STATUS' USING ERRCODE = '22023';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtext('payment:' || p_payment_id::text));
  SELECT * INTO v_payment FROM public.payments WHERE id = p_payment_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'PAYMENT_NOT_FOUND' USING ERRCODE = 'P0002'; END IF;
  IF p_amount_paise <= 0 OR p_amount_paise > v_payment.amount_paise THEN
    RAISE EXCEPTION 'INVALID_REFUND_AMOUNT' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.refunds (
    payment_id, order_id, user_id, razorpay_refund_id, amount_paise, reason, status, auto_approved, decided_at, gateway_refunded_at
  ) VALUES (
    v_payment.id, v_payment.order_id, v_payment.user_id, p_razorpay_refund_id, p_amount_paise,
    'Duplicate charge for an already-unlocked order (original purchase stays active)', p_status, true, now(),
    CASE WHEN p_status = 'processed' THEN now() ELSE NULL END
  )
  ON CONFLICT (razorpay_refund_id) DO UPDATE
    SET status = CASE WHEN public.refunds.status = 'processed' THEN 'processed' ELSE EXCLUDED.status END,
        gateway_refunded_at = CASE WHEN EXCLUDED.status = 'processed' THEN coalesce(public.refunds.gateway_refunded_at, now()) ELSE public.refunds.gateway_refunded_at END,
        updated_at = now();

  SELECT coalesce(sum(r.amount_paise), 0)::int INTO v_new_refunded
  FROM public.refunds r WHERE r.payment_id = v_payment.id AND r.status = 'processed';

  UPDATE public.payments p
  SET refunded_amount_paise = v_new_refunded,
      status = CASE WHEN v_new_refunded >= p.amount_paise THEN 'refunded' WHEN v_new_refunded > 0 THEN 'partially_refunded' ELSE p.status END,
      updated_at = now()
  WHERE p.id = v_payment.id;

  -- Deliberately does NOT touch public.orders.status or public.entitlements for the paid order.
  RETURN jsonb_build_object('paymentId', v_payment.id, 'refundedAmountPaise', v_new_refunded, 'originalOrderUnchanged', true);
END;
$$;

NOTIFY pgrst, 'reload schema';
