-- QueensGuard Resume AI — migration 13: revoke unintended PUBLIC/anon/authenticated EXECUTE on duplicate-refund RPC
-- and reuse any pre-existing auto-approved refunds row for that payment so billing history stays clean.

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
  v_existing_id uuid;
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

  SELECT id INTO v_existing_id FROM public.refunds
  WHERE payment_id = p_payment_id AND status IN ('requested', 'approved') AND razorpay_refund_id IS NULL
  ORDER BY created_at ASC LIMIT 1;

  IF v_existing_id IS NOT NULL THEN
    UPDATE public.refunds r SET
      razorpay_refund_id = p_razorpay_refund_id,
      amount_paise = p_amount_paise,
      reason = 'Duplicate charge for an already-unlocked order (original purchase stays active)',
      status = p_status,
      auto_approved = true,
      decided_at = coalesce(r.decided_at, now()),
      gateway_refunded_at = CASE WHEN p_status = 'processed' THEN coalesce(r.gateway_refunded_at, now()) ELSE r.gateway_refunded_at END,
      updated_at = now()
    WHERE r.id = v_existing_id;
  ELSE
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
  END IF;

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

REVOKE EXECUTE ON FUNCTION public.record_duplicate_payment_refund(uuid, text, integer, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_duplicate_payment_refund(uuid, text, integer, text) TO service_role;

CREATE SCHEMA IF NOT EXISTS supabase_migrations;
CREATE TABLE IF NOT EXISTS supabase_migrations.schema_migrations (
  version text PRIMARY KEY,
  statements text[],
  name text
);
INSERT INTO supabase_migrations.schema_migrations (version, name) VALUES ('20261221000013', 'security_and_duplicate_refund_reuse') ON CONFLICT (version) DO NOTHING;

NOTIFY pgrst, 'reload schema';
