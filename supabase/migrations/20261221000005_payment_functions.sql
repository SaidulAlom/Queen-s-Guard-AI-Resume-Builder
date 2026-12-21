-- QueensGuard Resume AI — migration 05: coupon reservation, invoices, idempotent payment/refund fulfillment.
-- All functions here are EXECUTE-only for service_role. No client can grant itself credits or entitlements.

CREATE OR REPLACE FUNCTION public.reserve_coupon_discount(p_order_id uuid, p_code text)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_catalog AS $$
DECLARE
  v_coupon public.coupons%ROWTYPE;
  v_order public.orders%ROWTYPE;
  v_plan public.plans%ROWTYPE;
  v_total_used integer;
  v_user_used integer;
  v_discount integer := 0;
  v_min_final integer;
  v_existing public.coupon_redemptions%ROWTYPE;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('coupon:' || upper(trim(p_code))));
  SELECT * INTO v_coupon FROM public.coupons c WHERE c.code = upper(trim(p_code)) FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'COUPON_INVALID' USING ERRCODE = 'P0001'; END IF;

  SELECT * INTO v_order FROM public.orders o WHERE o.id = p_order_id FOR UPDATE;
  IF NOT FOUND OR v_order.status <> 'created' THEN RAISE EXCEPTION 'ORDER_NOT_OPEN' USING ERRCODE = 'P0001'; END IF;
  SELECT * INTO v_plan FROM public.plans p WHERE p.id = v_order.plan_id;
  SELECT coalesce((value ->> 'minimumPayablePaise')::int, 4900) INTO v_min_final FROM public.app_settings s WHERE s.key = 'billing';
  v_min_final := coalesce(v_min_final, 4900);

  -- Release stale reservations past their 30-minute checkout window.
  UPDATE public.coupon_redemptions cr SET status = 'released', updated_at = now()
  WHERE cr.coupon_id = v_coupon.id AND cr.status = 'reserved' AND cr.reserved_at < now() - interval '30 minutes';

  SELECT * INTO v_existing FROM public.coupon_redemptions cr WHERE cr.order_id = p_order_id AND cr.status <> 'released';
  IF FOUND THEN
    IF v_existing.coupon_id <> v_coupon.id THEN RAISE EXCEPTION 'ANOTHER_COUPON_APPLIED' USING ERRCODE = 'P0001'; END IF;
    RETURN jsonb_build_object('code', v_coupon.code, 'subtotalPaise', v_order.subtotal_paise, 'discountPaise', v_order.discount_paise, 'amountPaise', v_order.amount_paise);
  END IF;

  IF NOT v_coupon.active OR v_coupon.starts_at > now() OR (v_coupon.expires_at IS NOT NULL AND v_coupon.expires_at <= now()) THEN
    RAISE EXCEPTION 'COUPON_EXPIRED_OR_INACTIVE' USING ERRCODE = 'P0001';
  END IF;
  IF v_order.subtotal_paise < v_coupon.min_amount_paise OR v_order.subtotal_paise < v_min_final OR v_plan.code = 'free' THEN
    RAISE EXCEPTION 'COUPON_MINIMUM_NOT_MET' USING ERRCODE = 'P0001';
  END IF;
  IF v_coupon.applies_to_codes IS NOT NULL AND array_length(v_coupon.applies_to_codes, 1) IS NOT NULL
     AND NOT (v_plan.code = ANY(v_coupon.applies_to_codes)) THEN
    RAISE EXCEPTION 'COUPON_NOT_APPLICABLE' USING ERRCODE = 'P0001';
  END IF;

  SELECT count(*) INTO v_total_used FROM public.coupon_redemptions cr
  WHERE cr.coupon_id = v_coupon.id AND cr.status IN ('reserved', 'redeemed');
  SELECT count(*) INTO v_user_used FROM public.coupon_redemptions cr
  WHERE cr.coupon_id = v_coupon.id AND cr.user_id = v_order.user_id AND cr.status IN ('reserved', 'redeemed');

  IF (v_coupon.max_redemptions IS NOT NULL AND v_total_used >= v_coupon.max_redemptions)
     OR v_user_used >= v_coupon.per_user_limit THEN
    RAISE EXCEPTION 'COUPON_LIMIT_REACHED' USING ERRCODE = 'P0001';
  END IF;

  IF v_coupon.type = 'percent' THEN
    v_discount := round(v_order.subtotal_paise * v_coupon.value / 100.0)::int;
    IF v_coupon.max_discount_paise IS NOT NULL THEN v_discount := LEAST(v_discount, v_coupon.max_discount_paise); END IF;
  ELSE
    v_discount := LEAST(v_order.subtotal_paise, v_coupon.value);
  END IF;
  v_discount := greatest(0, LEAST(v_discount, v_order.subtotal_paise - v_min_final));

  INSERT INTO public.coupon_redemptions (coupon_id, user_id, order_id, status)
  VALUES (v_coupon.id, v_order.user_id, p_order_id, 'reserved')
  ON CONFLICT (coupon_id, user_id, order_id) DO UPDATE SET status = 'reserved', reserved_at = now(), updated_at = now();

  UPDATE public.orders o SET coupon_id = v_coupon.id, discount_paise = v_discount, amount_paise = v_order.subtotal_paise - v_discount, updated_at = now()
  WHERE o.id = p_order_id;

  RETURN jsonb_build_object('code', v_coupon.code, 'subtotalPaise', v_order.subtotal_paise, 'discountPaise', v_discount, 'amountPaise', v_order.subtotal_paise - v_discount);
END;
$$;

CREATE OR REPLACE FUNCTION public.insert_plan_grants(
  p_user_id uuid,
  p_plan_id uuid,
  p_source_type text,
  p_source_id text,
  p_resume_id uuid,
  p_start timestamptz,
  p_period_end timestamptz,
  p_payment_id uuid DEFAULT NULL
) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_catalog AS $$
DECLARE
  v_plan public.plans%ROWTYPE;
  g record;
  v_exp timestamptz;
  v_target_resume uuid;
BEGIN
  SELECT * INTO v_plan FROM public.plans WHERE id = p_plan_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'PLAN_NOT_FOUND' USING ERRCODE = 'P0002'; END IF;

  FOR g IN SELECT value FROM jsonb_array_elements(coalesce(v_plan.entitlements -> 'grants', '[]'::jsonb)) LOOP
    IF coalesce(g.value ->> 'scope', 'account') = 'resume' THEN
      v_target_resume := p_resume_id;
      IF v_target_resume IS NULL THEN RAISE EXCEPTION 'RESUME_REQUIRED_FOR_GRANT' USING ERRCODE = 'P0001'; END IF;
    ELSE
      v_target_resume := NULL;
    END IF;

    IF coalesce((g.value ->> 'lifetime')::boolean, false) THEN
      v_exp := NULL;
    ELSIF coalesce((g.value ->> 'untilPeriodEnd')::boolean, false) THEN
      v_exp := coalesce(p_period_end, p_start + interval '30 days');
    ELSIF (g.value ->> 'days') IS NOT NULL THEN
      v_exp := p_start + make_interval(days => (g.value ->> 'days')::int);
    ELSE
      v_exp := p_period_end;
    END IF;

    INSERT INTO public.entitlements (user_id, source_type, source_id, feature, plan_id, resume_id, starts_at, expires_at, metadata)
    VALUES (
      p_user_id, p_source_type, left(p_source_id, 120), left(g.value ->> 'feature', 60), p_plan_id, v_target_resume,
      p_start, v_exp, CASE WHEN p_payment_id IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('paymentId', p_payment_id) END
    )
    ON CONFLICT ON CONSTRAINT entitlements_source_feature_unique DO NOTHING;
  END LOOP;
END;
$$;

-- Sequential per Indian financial year (Apr–Mar) under advisory lock. GST is split out of tax-inclusive price only
-- when gstRegistered=true and GSTIN is present, so the customer is never overcharged.
CREATE OR REPLACE FUNCTION public.create_invoice_for_payment(p_payment_id uuid)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_catalog AS $$
DECLARE
  v_payment public.payments%ROWTYPE;
  v_order public.orders%ROWTYPE;
  v_existing uuid;
  v_local timestamptz;
  v_year int;
  v_month int;
  v_fy_start int;
  v_fy text;
  v_seq bigint;
  v_number text;
  v_new_id uuid;
  v_billing jsonb;
  v_gst boolean;
  v_gstin text;
  v_rate numeric;
  v_gst_paise integer := 0;
  v_gst_amount integer;
  v_subtotal integer;
  v_discount integer;
  v_seller jsonb;
  v_buyer_name text;
  v_desc text;
  v_plan_name text;
BEGIN
  SELECT id INTO v_existing FROM public.invoices WHERE payment_id = p_payment_id;
  IF v_existing IS NOT NULL THEN RETURN v_existing; END IF;

  SELECT * INTO v_payment FROM public.payments WHERE id = p_payment_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'PAYMENT_NOT_FOUND' USING ERRCODE = 'P0002'; END IF;
  IF v_payment.status NOT IN ('captured', 'partially_refunded', 'refunded') THEN
    RAISE EXCEPTION 'PAYMENT_NOT_CAPTURED' USING ERRCODE = 'P0001';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('invoices:' || to_char(now() AT TIME ZONE 'Asia/Kolkata', 'YYYY')));
  -- Lock exact FY key below after computing it.
  v_local := coalesce(v_payment.captured_at, v_payment.created_at, now()) AT TIME ZONE 'Asia/Kolkata';
  v_year := extract(year FROM v_local)::int;
  v_month := extract(month FROM v_local)::int;
  v_fy_start := CASE WHEN v_month >= 4 THEN v_year ELSE v_year - 1 END;
  PERFORM pg_advisory_xact_lock(hashtext('invoice-fy:' || v_fy_start::text));

  SELECT id INTO v_existing FROM public.invoices WHERE payment_id = p_payment_id;
  IF v_existing IS NOT NULL THEN RETURN v_existing; END IF;

  v_fy := v_fy_start::text || '-' || lpad(((v_fy_start + 1) % 100)::text, 2, '0');
  SELECT coalesce(max(sequence_number), 0) + 1 INTO v_seq FROM public.invoices WHERE financial_year = v_fy;

  IF v_payment.order_id IS NOT NULL THEN
    SELECT * INTO v_order FROM public.orders WHERE id = v_payment.order_id;
  END IF;
  v_subtotal := coalesce(v_order.subtotal_paise, v_payment.amount_paise);
  v_discount := coalesce(v_order.discount_paise, 0);
  SELECT name INTO v_plan_name FROM public.plans p WHERE p.id = v_order.plan_id;
  v_desc := coalesce(v_plan_name, CASE WHEN v_payment.subscription_id IS NOT NULL THEN 'Subscription charge' ELSE 'QueensGuard Resume AI purchase' END);

  SELECT value INTO v_billing FROM public.app_settings WHERE key = 'billing';
  v_billing := coalesce(v_billing, '{}'::jsonb);
  v_gst := coalesce((v_billing ->> 'gstRegistered')::boolean, false);
  v_seller := coalesce(v_billing -> 'seller', '{}'::jsonb);
  v_gstin := coalesce(v_seller ->> 'gstin', '');
  v_rate := coalesce((v_billing ->> 'gstRatePercent')::numeric, 18);
  IF v_gst AND v_gstin <> '' THEN
    v_gst_amount := round(v_payment.amount_paise * v_rate / (100 + v_rate))::int;
  ELSE
    v_gst_amount := 0;
  END IF;
  v_seller := jsonb_set(v_seller, '{gstRegistered}', to_jsonb(v_gst AND v_gstin <> '')) || jsonb_build_object('gstRatePercent', v_rate);

  SELECT coalesce(nullif(name, ''), 'Customer') INTO v_buyer_name FROM public.profiles WHERE user_id = v_payment.user_id;
  v_number := 'QG/' || v_fy || '/' || lpad(v_seq::text, 6, '0');

  INSERT INTO public.invoices (
    user_id, payment_id, number, financial_year, sequence_number, subtotal_paise, discount_paise,
    gst_paise, total_paise, currency, is_test, seller_details, buyer_snapshot, line_items, issued_at
  ) VALUES (
    v_payment.user_id, p_payment_id, v_number, v_fy, v_seq, v_subtotal, v_discount,
    v_gst_amount, v_payment.amount_paise, v_payment.currency, v_payment.is_test,
    v_seller,
    jsonb_build_object('name', coalesce(v_buyer_name, 'Customer')),
    jsonb_build_array(jsonb_build_object('description', v_desc, 'quantity', 1, 'grossPaise', v_subtotal, 'discountPaise', v_discount, 'amountPaise', v_payment.amount_paise)),
    coalesce(v_payment.captured_at, now())
  ) RETURNING id INTO v_new_id;

  RETURN v_new_id;
END;
$$;

-- Transaction-safe capture from Razorpay Orders (one-time unlocks and fixed-term non-renewing passes).
CREATE OR REPLACE FUNCTION public.apply_payment_capture(
  p_razorpay_payment_id text,
  p_amount_paise integer,
  p_currency text DEFAULT 'INR',
  p_method text DEFAULT NULL,
  p_razorpay_order_id text DEFAULT NULL,
  p_gateway_created_at timestamptz DEFAULT now(),
  p_is_test boolean DEFAULT false,
  p_status text DEFAULT 'captured',
  p_order_id uuid DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_catalog AS $$
DECLARE
  v_order public.orders%ROWTYPE;
  v_plan public.plans%ROWTYPE;
  v_payment_id uuid;
  v_already boolean := false;
  v_first_activation boolean := false;
  v_invoice_id uuid;
  v_start timestamptz;
  v_end timestamptz;
  v_existing_end timestamptz;
  v_days integer;
  v_sub_id uuid;
  v_red_rows integer := 0;
  r record;
BEGIN
  IF p_status <> 'captured' THEN RAISE EXCEPTION 'PAYMENT_NOT_CAPTURED' USING ERRCODE = 'P0001'; END IF;
  PERFORM pg_advisory_xact_lock(hashtext('payment:' || p_razorpay_payment_id));

  SELECT * INTO v_order FROM public.orders o
  WHERE (p_order_id IS NOT NULL AND o.id = p_order_id)
     OR (p_razorpay_order_id IS NOT NULL AND o.razorpay_order_id = p_razorpay_order_id)
  ORDER BY (p_order_id IS NOT NULL AND o.id = p_order_id) DESC
  LIMIT 1 FOR UPDATE;

  IF NOT FOUND THEN RAISE EXCEPTION 'LOCAL_ORDER_NOT_FOUND' USING ERRCODE = 'P0002'; END IF;
  IF v_order.razorpay_order_id IS NULL OR v_order.razorpay_order_id <> coalesce(p_razorpay_order_id, v_order.razorpay_order_id) THEN
    RAISE EXCEPTION 'ORDER_ID_MISMATCH' USING ERRCODE = 'P0001';
  END IF;
  IF p_amount_paise <> v_order.amount_paise OR upper(p_currency) <> upper(v_order.currency) THEN
    RAISE EXCEPTION 'PAYMENT_AMOUNT_MISMATCH' USING ERRCODE = 'P0001';
  END IF;
  SELECT * INTO v_plan FROM public.plans WHERE id = v_order.plan_id;
  IF NOT FOUND OR v_plan.kind = 'free' THEN RAISE EXCEPTION 'FREE_PLAN_NOT_PURCHASABLE' USING ERRCODE = 'P0001'; END IF;

  SELECT id INTO v_payment_id FROM public.payments WHERE razorpay_payment_id = p_razorpay_payment_id;
  v_already := v_payment_id IS NOT NULL;
  IF NOT v_already THEN
    INSERT INTO public.payments (
      user_id, order_id, razorpay_payment_id, razorpay_order_id, method, status, amount_paise, currency,
      is_test, gateway_created_at, captured_at
    ) VALUES (
      v_order.user_id, v_order.id, p_razorpay_payment_id, v_order.razorpay_order_id, p_method, 'captured', p_amount_paise,
      upper(p_currency), p_is_test, p_gateway_created_at, now()
    ) RETURNING id INTO v_payment_id;
  END IF;

  IF NOT v_already THEN
    UPDATE public.orders o
    SET status = CASE WHEN status IN ('refunded') THEN status ELSE 'paid' END,
        paid_at = coalesce(paid_at, p_gateway_created_at), updated_at = now()
    WHERE id = v_order.id AND o.paid_at IS NULL
    RETURNING true INTO v_first_activation;
    v_first_activation := coalesce(v_first_activation, false);
  END IF;

  IF v_first_activation THEN
    -- Coupon redemption moves reserved -> redeemed once.
    UPDATE public.coupon_redemptions cr SET status = 'redeemed', redeemed_at = now(), updated_at = now()
    WHERE cr.order_id = v_order.id AND cr.status = 'reserved';
    GET DIAGNOSTICS v_red_rows = ROW_COUNT;
    IF v_red_rows > 0 THEN
      UPDATE public.coupons c SET times_redeemed = c.times_redeemed + v_red_rows, updated_at = now() WHERE id = v_order.coupon_id;
    END IF;

    IF v_plan.kind = 'subscription' OR v_order.checkout_kind = 'fixed_term' THEN
      SELECT max(s.current_period_end) INTO v_existing_end FROM public.subscriptions s
      WHERE s.user_id = v_order.user_id AND s.plan_id = v_plan.id AND s.provider_mode = 'fixed_term' AND s.status = 'active';
      v_start := CASE WHEN v_existing_end IS NOT NULL AND v_existing_end > now() THEN v_existing_end ELSE now() END;
      v_days := coalesce(v_order.access_days, v_plan.duration_days, 30);
      v_end := v_start + make_interval(days => v_days);
      v_start := now();

      INSERT INTO public.subscriptions (
        user_id, plan_id, order_id, provider_mode, status, current_period_start, current_period_end, last_payment_event_at, metadata
      ) VALUES (
        v_order.user_id, v_plan.id, v_order.id, 'fixed_term', 'active', v_start, v_end, p_gateway_created_at,
        jsonb_build_object('fixedTerm', true, 'noAutoRenew', true)
      ) RETURNING id INTO v_sub_id;

      PERFORM public.insert_plan_grants(v_order.user_id, v_plan.id, 'order', v_order.id::text, v_order.resume_id, v_start, v_end, v_payment_id);
      -- Fixed-term pass grants initial monthly allowance once per order and future months via refresh job.
      IF coalesce((v_plan.entitlements ->> 'lightCredits')::int, 0) > 0 THEN
        PERFORM public.refresh_user_credit_pool(v_order.user_id, 'light', (v_plan.entitlements ->> 'lightCredits')::int, 'order-start:' || v_order.id::text);
      END IF;
      IF coalesce((v_plan.entitlements ->> 'deepCredits')::int, 0) > 0 THEN
        PERFORM public.refresh_user_credit_pool(v_order.user_id, 'deep', (v_plan.entitlements ->> 'deepCredits')::int, 'order-start:' || v_order.id::text);
      END IF;
    ELSE
      PERFORM public.insert_plan_grants(v_order.user_id, v_plan.id, 'order', v_order.id::text, v_order.resume_id, now(), NULL, v_payment_id);
      IF coalesce((v_plan.entitlements ->> 'lightCredits')::int, 0) > 0 THEN
        PERFORM public.grant_credit_pool(v_order.user_id, 'light', (v_plan.entitlements ->> 'lightCredits')::int, 'purchase_credit_pack', 'order-grant:' || v_order.id::text || ':light');
      END IF;
      IF coalesce((v_plan.entitlements ->> 'deepCredits')::int, 0) > 0 THEN
        PERFORM public.grant_credit_pool(v_order.user_id, 'deep', (v_plan.entitlements ->> 'deepCredits')::int, 'purchase_credit_pack', 'order-grant:' || v_order.id::text || ':deep');
      END IF;
    END IF;

    -- Referral moves to 7-day refund hold once on friend's first payment.
    FOR r IN SELECT ref.id FROM public.referrals ref WHERE ref.referred_id = v_order.user_id AND ref.status = 'pending' LOOP
      UPDATE public.referrals ref SET status = 'qualified', first_order_id = v_order.id, qualified_at = now(),
        refund_hold_until = now() + interval '7 days', updated_at = now()
      WHERE ref.id = r.id;
      INSERT INTO public.jobs (type, payload, run_at, dedupe_key, priority)
      SELECT 'process_referral', jsonb_build_object('referralId', r.id), now() + interval '7 days', 'referral-hold:' || r.id::text, 90
      WHERE NOT EXISTS (SELECT 1 FROM public.jobs j WHERE j.dedupe_key = 'referral-hold:' || r.id::text);
    END LOOP;
  ELSE
    -- A second, distinct payment captured against an already-paid order: record it but auto-refund and never double-unlock.
    INSERT INTO public.refunds (payment_id, order_id, user_id, amount_paise, reason, status, auto_approved, decided_at)
    VALUES (v_payment_id, v_order.id, v_order.user_id, p_amount_paise, 'Duplicate charge for an already-paid order', 'approved', true, now())
    ON CONFLICT DO NOTHING;
    INSERT INTO public.jobs (type, payload, dedupe_key, priority)
    VALUES ('auto_refund_payment', jsonb_build_object('paymentId', v_payment_id, 'reason', 'duplicate_charge'), 'auto-refund:' || v_payment_id::text, 10)
    ON CONFLICT (dedupe_key) DO NOTHING;
    INSERT INTO public.notifications (user_id, type, title, body, href)
    VALUES (v_order.user_id, 'duplicate_payment', 'Duplicate payment received — refund initiated', 'We detected an extra payment on an order that was already unlocked. A refund has been queued automatically.', '/app/billing');
  END IF;

  v_invoice_id := public.create_invoice_for_payment(v_payment_id);

  IF NOT v_already THEN
    INSERT INTO public.jobs (type, payload, dedupe_key, priority) VALUES
      ('send_payment_email', jsonb_build_object('paymentId', v_payment_id, 'invoiceId', v_invoice_id), 'payment-email:' || v_payment_id::text, 20)
    ON CONFLICT (dedupe_key) DO NOTHING;
  END IF;

  RETURN jsonb_build_object('paymentId', v_payment_id, 'invoiceId', v_invoice_id, 'orderId', v_order.id, 'activatedNow', v_first_activation);
END;
$$;

-- Verified subscription lifecycle updates (created/activated/charged/pending/halted/cancelled/completed/paused).
CREATE OR REPLACE FUNCTION public.apply_subscription_state(
  p_razorpay_subscription_id text,
  p_status text,
  p_current_period_start timestamptz DEFAULT NULL,
  p_current_period_end timestamptz DEFAULT NULL,
  p_cancel_at_period_end boolean DEFAULT NULL,
  p_gateway_event_time timestamptz DEFAULT now()
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_catalog AS $$
DECLARE
  v_sub public.subscriptions%ROWTYPE;
  v_plan public.plans%ROWTYPE;
  v_end timestamptz;
BEGIN
  SELECT * INTO v_sub FROM public.subscriptions s WHERE s.razorpay_subscription_id = p_razorpay_subscription_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'LOCAL_SUBSCRIPTION_NOT_FOUND' USING ERRCODE = 'P0002'; END IF;
  IF v_sub.last_payment_event_at IS NOT NULL AND p_gateway_event_time < v_sub.last_payment_event_at THEN
    RETURN jsonb_build_object('applied', false, 'reason', 'OUT_OF_ORDER_IGNORED', 'subscriptionId', v_sub.id);
  END IF;

  v_end := coalesce(p_current_period_end, v_sub.current_period_end,
    CASE WHEN (SELECT billing_interval FROM public.plans WHERE id = v_sub.plan_id) = 'year'
      THEN now() + interval '1 year' ELSE now() + interval '1 month' END);

  UPDATE public.subscriptions s SET
    status = p_status,
    current_period_start = coalesce(p_current_period_start, s.current_period_start),
    current_period_end = v_end,
    cancel_at_period_end = coalesce(p_cancel_at_period_end, s.cancel_at_period_end),
    cancelled_at = CASE WHEN p_status IN ('cancelled', 'completed') THEN coalesce(s.cancelled_at, p_gateway_event_time) ELSE s.cancelled_at END,
    grace_until = CASE WHEN p_status IN ('pending', 'halted', 'past_due') THEN coalesce(s.grace_until, now() + interval '3 days') ELSE NULL END,
    last_payment_event_at = p_gateway_event_time,
    updated_at = now()
  WHERE s.id = v_sub.id;

  IF p_status IN ('active', 'trialing') THEN
    PERFORM public.insert_plan_grants(v_sub.user_id, v_sub.plan_id, 'subscription', v_sub.id::text || ':' || floor(extract(epoch FROM v_end))::text,
      NULL, now(), v_end, NULL);
  END IF;

  IF p_status = 'pending' OR p_status = 'halted' OR p_status = 'past_due' THEN
    INSERT INTO public.notifications (user_id, type, title, body, href)
    VALUES (v_sub.user_id, 'subscription_payment_issue', 'Subscription payment needs attention', 'Update your payment method in billing. Any grace access and period end are shown on your billing page.', '/app/billing');
  END IF;

  RETURN jsonb_build_object('applied', true, 'subscriptionId', v_sub.id, 'periodEnd', v_end);
END;
$$;

-- Refund state sync. Never downgrades processed back to processing. Full processed refunds revoke linked entitlements.
CREATE OR REPLACE FUNCTION public.apply_refund_result(
  p_razorpay_refund_id text,
  p_razorpay_payment_id text,
  p_amount_paise integer,
  p_status text,
  p_refund_id uuid DEFAULT NULL,
  p_event_time timestamptz DEFAULT now()
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_catalog AS $$
DECLARE
  v_payment public.payments%ROWTYPE;
  v_refund public.refunds%ROWTYPE;
  v_total_refunded integer;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('refund-payment:' || p_razorpay_payment_id));
  SELECT * INTO v_payment FROM public.payments WHERE razorpay_payment_id = p_razorpay_payment_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'PAYMENT_NOT_FOUND' USING ERRCODE = 'P0002'; END IF;

  IF p_refund_id IS NOT NULL THEN
    SELECT * INTO v_refund FROM public.refunds WHERE id = p_refund_id AND payment_id = v_payment.id FOR UPDATE;
  END IF;
  IF v_refund.id IS NULL THEN
    SELECT * INTO v_refund FROM public.refunds WHERE razorpay_refund_id = p_razorpay_refund_id FOR UPDATE;
  END IF;

  IF v_refund.id IS NULL THEN
    INSERT INTO public.refunds (payment_id, order_id, user_id, razorpay_refund_id, amount_paise, reason, status, decided_at, gateway_refunded_at)
    VALUES (v_payment.id, v_payment.order_id, v_payment.user_id, p_razorpay_refund_id, p_amount_paise, 'Processed via payment gateway', p_status,
      p_event_time, CASE WHEN p_status = 'processed' THEN p_event_time ELSE NULL END)
    RETURNING * INTO v_refund;
  ELSE
    UPDATE public.refunds r SET
      razorpay_refund_id = coalesce(r.razorpay_refund_id, p_razorpay_refund_id),
      status = CASE WHEN r.status = 'processed' THEN 'processed' WHEN r.status IN ('rejected', 'failed') AND p_status <> 'processed' THEN r.status ELSE p_status END,
      gateway_refunded_at = CASE WHEN p_status = 'processed' THEN coalesce(r.gateway_refunded_at, p_event_time) ELSE r.gateway_refunded_at END,
      decided_at = coalesce(r.decided_at, CASE WHEN p_status IN ('approved', 'processed', 'rejected', 'failed') THEN p_event_time END),
      updated_at = now()
    WHERE r.id = v_refund.id;
  END IF;

  SELECT coalesce(sum(r.amount_paise), 0)::int INTO v_total_refunded FROM public.refunds r
  WHERE r.payment_id = v_payment.id AND r.status = 'processed';

  UPDATE public.payments p SET
    refunded_amount_paise = v_total_refunded,
    status = CASE WHEN v_total_refunded >= p.amount_paise THEN 'refunded' WHEN v_total_refunded > 0 THEN 'partially_refunded' WHEN p.status = 'refunded' THEN 'captured' ELSE p.status END,
    updated_at = now()
  WHERE p.id = v_payment.id;

  IF v_payment.order_id IS NOT NULL THEN
    UPDATE public.orders o SET status = CASE WHEN v_total_refunded >= o.amount_paise THEN 'refunded' ELSE 'partially_refunded' END, updated_at = now()
    WHERE o.id = v_payment.order_id AND v_total_refunded > 0;
  END IF;

  IF v_total_refunded >= v_payment.amount_paise THEN
    UPDATE public.entitlements e SET revoked_at = coalesce(revoked_at, now()), updated_at = now()
    WHERE e.user_id = v_payment.user_id AND e.revoked_at IS NULL
      AND (e.metadata ->> 'paymentId' = v_payment.id::text OR (v_payment.order_id IS NOT NULL AND e.source_type = 'order' AND e.source_id = v_payment.order_id::text));

    IF v_payment.order_id IS NOT NULL THEN
      UPDATE public.subscriptions s SET status = 'cancelled', cancelled_at = now(), cancel_at_period_end = true, updated_at = now()
      WHERE s.order_id = v_payment.order_id;
    END IF;
  END IF;

  RETURN jsonb_build_object('refundId', v_refund.id, 'paymentId', v_payment.id, 'refundedAmountPaise', v_total_refunded, 'fullyRefunded', v_total_refunded >= v_payment.amount_paise);
END;
$$;

CREATE OR REPLACE FUNCTION public.record_paid_resume_download(p_user_id uuid, p_resume_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_catalog AS $$
BEGIN
  UPDATE public.resumes r SET last_downloaded_at = coalesce(r.last_downloaded_at, now()), updated_at = now()
  WHERE r.id = p_resume_id AND r.user_id = p_user_id;
  UPDATE public.orders o SET downloaded_at = coalesce(downloaded_at, now()), updated_at = now()
  WHERE o.user_id = p_user_id AND o.resume_id = p_resume_id AND o.status = 'paid' AND o.downloaded_at IS NULL;
END;
$$;

REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA public FROM PUBLIC;
-- Re-grant only functions intended for specific roles (explicit list avoids accidental RPC exposure).
GRANT EXECUTE ON FUNCTION public.jwt_role(), public.is_service_role(), public.is_admin(), public.is_support_or_admin(),
  public.owns_resume(uuid), public.owns_resume_any_state(uuid) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.save_resume(uuid, text, jsonb, jsonb, text, integer), public.mark_notification_read(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.reserve_coupon_discount(uuid, text), public.insert_plan_grants(uuid, uuid, text, text, uuid, timestamptz, timestamptz, uuid),
  public.create_invoice_for_payment(uuid), public.apply_payment_capture(text, integer, text, text, text, timestamptz, boolean, text, uuid),
  public.apply_subscription_state(text, text, timestamptz, timestamptz, boolean, timestamptz),
  public.apply_refund_result(text, text, integer, text, uuid, timestamptz), public.record_paid_resume_download(uuid, uuid),
  public.credit_pool_balance(uuid, text), public.reserve_ai_credits(uuid, text, integer, text),
  public.refund_ai_credits(uuid, text, text, text), public.grant_credit_pool(uuid, text, integer, text, text),
  public.refresh_user_credit_pool(uuid, text, integer, text), public.check_rate_limit(text, integer, integer),
  public.claim_due_jobs(integer, text), public.complete_job(uuid, boolean, text), public.has_entitlement(uuid, text, uuid) TO service_role;
