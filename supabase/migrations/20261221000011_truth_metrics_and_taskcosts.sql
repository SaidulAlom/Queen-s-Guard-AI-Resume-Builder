-- Migration 11: Align admin aggregate metrics with policy (non-anon denominator, net live revenue, AutoPay-only MRR),
-- stack fixed-term pass period dates consistently + record isTest metadata, and keep ai_runtime.taskCosts to implemented MVP tasks only.

CREATE OR REPLACE FUNCTION public.apply_payment_capture(p_razorpay_payment_id text, p_amount_paise integer, p_currency text DEFAULT 'INR'::text, p_method text DEFAULT NULL::text, p_razorpay_order_id text DEFAULT NULL::text, p_gateway_created_at timestamp with time zone DEFAULT now(), p_is_test boolean DEFAULT false, p_status text DEFAULT 'captured'::text, p_order_id uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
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

      INSERT INTO public.subscriptions (
        user_id, plan_id, order_id, provider_mode, status, current_period_start, current_period_end, last_payment_event_at, metadata
      ) VALUES (
        v_order.user_id, v_plan.id, v_order.id, 'fixed_term', 'active', v_start, v_end, p_gateway_created_at,
        jsonb_build_object('fixedTerm', true, 'noAutoRenew', true, 'isTest', p_is_test)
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
$function$;

CREATE OR REPLACE FUNCTION public.admin_overview(p_days integer DEFAULT 30)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
DECLARE
  v_days integer := greatest(1, least(coalesce(p_days, 30), 365));
  v_since timestamptz := now() - make_interval(days => greatest(1, least(coalesce(p_days, 30), 365)));
  v_total_users bigint;
  v_new_users bigint;
  v_pay_users_period bigint;
  v_paid_ever_users bigint;
  v_gross_period bigint;
  v_refunds_period bigint;
  v_gross_all bigint;
  v_refunds_all bigint;
  v_mrr bigint;
  v_active_subs bigint;
  v_ai_cost_period bigint;
  v_ai_cost_today bigint;
  v_cap bigint;
  v_net_live_all bigint;
  v_net_live_period bigint;
  v_reg_non_anon bigint;
BEGIN
  SELECT count(*) INTO v_reg_non_anon FROM public.profiles pr
  JOIN auth.users u ON u.id = pr.user_id
  WHERE coalesce(u.is_anonymous, false) = false;
  SELECT count(*) INTO v_new_users FROM public.profiles pr
  JOIN auth.users u ON u.id = pr.user_id
  WHERE coalesce(u.is_anonymous, false) = false AND pr.created_at >= v_since;
  v_total_users := v_reg_non_anon;
  v_pay_users_period := 0;

  SELECT count(DISTINCT pm.user_id) INTO v_paid_ever_users FROM public.payments pm
  JOIN auth.users u ON u.id = pm.user_id
  WHERE pm.is_test = false AND pm.user_id IS NOT NULL
    AND coalesce(u.is_anonymous, false) = false
    AND pm.status IN ('captured', 'partially_refunded');

  SELECT coalesce(sum(greatest(0, pm.amount_paise - coalesce(pm.refunded_amount_paise, 0))), 0)::bigint
    INTO v_net_live_all
  FROM public.payments pm
  WHERE pm.is_test = false AND pm.status IN ('captured', 'partially_refunded', 'refunded');
  SELECT coalesce(sum(greatest(0, pm.amount_paise - coalesce(pm.refunded_amount_paise, 0))), 0)::bigint
    INTO v_net_live_period
  FROM public.payments pm
  WHERE pm.is_test = false AND pm.status IN ('captured', 'partially_refunded', 'refunded') AND pm.captured_at >= v_since;

  v_gross_period := v_net_live_period;
  v_refunds_period := 0;
  v_gross_all := v_net_live_all;
  v_refunds_all := 0;

  SELECT coalesce(sum(CASE WHEN p.billing_interval = 'year' THEN round(p.price_paise / 12.0)::int ELSE p.price_paise END), 0)::bigint,
         count(*)::bigint
  INTO v_mrr, v_active_subs
  FROM public.subscriptions s JOIN public.plans p ON p.id = s.plan_id
  WHERE s.provider_mode = 'razorpay' AND s.status IN ('active', 'trialing')
    AND (s.current_period_end IS NULL OR s.current_period_end > now())
    AND NOT EXISTS (
      SELECT 1 FROM public.payments pm WHERE pm.order_id = s.order_id AND pm.is_test = true
    );

  SELECT coalesce(sum(cost_paise), 0)::bigint INTO v_ai_cost_period FROM public.ai_usage WHERE created_at >= v_since;
  SELECT coalesce(sum(cost_paise), 0)::bigint INTO v_ai_cost_today FROM public.ai_usage WHERE created_at >= (now() AT TIME ZONE 'UTC')::date;
  SELECT coalesce((value ->> 'dailySpendCapPaise')::int, 5000) INTO v_cap FROM public.app_settings WHERE key = 'ai_runtime';
  v_cap := coalesce(v_cap, 5000);

  RETURN jsonb_build_object(
    'windowDays', v_days,
    'totalUsers', v_total_users,
    'newUsersInPeriod', v_new_users,
    'suspendedUsers', (SELECT count(*) FROM public.profiles WHERE status = 'suspended'),
    'totalRevenuePaise', greatest(0, v_gross_all - v_refunds_all),
    'grossRevenuePaise', v_gross_all,
    'refundedTotalPaise', v_refunds_all,
    'revenueInPeriodPaise', greatest(0, v_gross_period - v_refunds_period),
    'mrrPaise', v_mrr,
    'activeSubscriptions', v_active_subs,
    'payingUsersAllTime', v_paid_ever_users,
    'conversionRatePercent', CASE WHEN v_new_users = 0 THEN 0 ELSE round(v_pay_users_period::numeric * 100.0 / v_new_users, 2) END,
    'arpuPaise', CASE WHEN v_paid_ever_users = 0 THEN 0 ELSE round(greatest(0, v_gross_all - v_refunds_all)::numeric / v_paid_ever_users, 0) END,
    'ai', jsonb_build_object(
      'costInPeriodPaise', v_ai_cost_period,
      'costTodayPaise', v_ai_cost_today,
      'dailyCapPaise', v_cap,
      'dailyCapPercent', CASE WHEN v_cap = 0 THEN 0 ELSE round(v_ai_cost_today::numeric * 100.0 / v_cap, 1) END,
      'tokensIn', (SELECT coalesce(sum(tokens_in), 0) FROM public.ai_usage WHERE created_at >= v_since),
      'tokensOut', (SELECT coalesce(sum(tokens_out), 0) FROM public.ai_usage WHERE created_at >= v_since),
      'callsInPeriod', (SELECT count(*) FROM public.ai_usage WHERE created_at >= v_since),
      'successCalls', (SELECT count(*) FROM public.ai_usage WHERE created_at >= v_since AND status = 'success'),
      'failedOrRefundedCalls', (SELECT count(*) FROM public.ai_usage WHERE created_at >= v_since AND status IN ('failed', 'refunded', 'rejected')),
      'avgLatencyMs', (SELECT coalesce(round(avg(latency_ms)), 0) FROM public.ai_usage WHERE created_at >= v_since AND status = 'success'),
      'byTask', (SELECT coalesce(jsonb_agg(jsonb_build_object('task', x.task, 'calls', x.calls, 'costPaise', x.cost) ORDER BY x.cost DESC), '[]'::jsonb) FROM (
        SELECT task, count(*)::int AS calls, coalesce(sum(cost_paise), 0)::bigint AS cost FROM public.ai_usage WHERE created_at >= v_since GROUP BY task ORDER BY sum(cost_paise) DESC NULLS LAST LIMIT 20
      ) x)
    ),
    'operations', jsonb_build_object(
      'openTickets', (SELECT count(*) FROM public.support_tickets WHERE status IN ('open', 'in_progress')),
      'paymentRefundsPending', (SELECT count(*) FROM public.refunds WHERE status IN ('requested', 'approved', 'processing')),
      'webhookBacklog', (SELECT count(*) FROM public.payment_events WHERE processed_at IS NULL AND status <> 'ignored'),
      'oldestQueuedWebhookSeconds', (SELECT coalesce(max(floor(extract(epoch FROM (now() - created_at))))::int, 0) FROM public.payment_events WHERE processed_at IS NULL AND status IN ('queued', 'processing')),
      'failedJobs', (SELECT count(*) FROM public.jobs WHERE status = 'failed'),
      'queuedJobs', (SELECT count(*) FROM public.jobs WHERE status IN ('queued', 'processing'))
    ),
    'dailySeries', (SELECT jsonb_agg(jsonb_build_object('date', to_char(d, 'YYYY-MM-DD'), 'signups', (SELECT count(*) FROM public.profiles WHERE created_at::date = d), 'revenuePaise', (SELECT coalesce(sum(greatest(0, amount_paise - coalesce(refunded_amount_paise, 0))), 0) FROM public.payments WHERE is_test = false AND status IN ('captured', 'partially_refunded', 'refunded') AND captured_at::date = d)) ORDER BY d) FROM (SELECT generate_series(current_date - 13, current_date, interval '1 day')::date AS d) g)
  );
END;
$function$;
REVOKE EXECUTE ON FUNCTION public.admin_overview(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_overview(integer) TO service_role;


UPDATE public.app_settings
SET value = jsonb_set(value, '{taskCosts}', '{"bullets":{"pool":"light","amount":1},"summary":{"pool":"light","amount":1},"skills":{"pool":"light","amount":1},"grammar":{"pool":"light","amount":1},"rewrite":{"pool":"light","amount":2},"cover_letter":{"pool":"light","amount":5},"extract_import":{"pool":"light","amount":5},"chat_collect":{"pool":"light","amount":1},"jd_analysis":{"pool":"light","amount":2},"ats_deep":{"pool":"deep","amount":1},"jd_tailor":{"pool":"deep","amount":1}}'::jsonb, true)
WHERE key = 'ai_runtime';

DO $mig11$ BEGIN IF to_regclass('public.schema_migrations') IS NOT NULL THEN INSERT INTO public.schema_migrations (version) VALUES ('20261221000011') ON CONFLICT (version) DO NOTHING; END IF; END $mig11$;

NOTIFY pgrst, 'reload schema';
