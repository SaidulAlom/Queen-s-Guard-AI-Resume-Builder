-- QueensGuard Resume AI — migration 12: truthful conversion, net/gross revenue, MRR test filtering and IST day buckets in admin_overview.
-- Applies cleanly on both hosted Supabase and isolated local PostgreSQL test databases.

CREATE OR REPLACE FUNCTION public.admin_overview(p_days integer DEFAULT 30)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $function$
DECLARE
  v_days integer := greatest(1, least(coalesce(p_days, 30), 365));
  v_since timestamptz := now() - make_interval(days => greatest(1, least(coalesce(p_days, 30), 365)));
  v_day_start_ist timestamptz := ((now() AT TIME ZONE 'Asia/Kolkata')::date)::timestamp AT TIME ZONE 'Asia/Kolkata';
  v_total_users bigint;
  v_new_users bigint;
  v_paid_ever_users bigint;
  v_gross_all bigint;
  v_refunds_all bigint;
  v_gross_period bigint;
  v_refunds_period bigint;
  v_mrr bigint;
  v_active_autopay bigint;
  v_ai_cost_period bigint;
  v_ai_cost_today bigint;
  v_cap bigint;
BEGIN
  SELECT count(*) INTO v_total_users FROM auth.users u
  WHERE coalesce(u.is_anonymous, false) = false;
  SELECT count(*) INTO v_new_users FROM auth.users u
  WHERE coalesce(u.is_anonymous, false) = false AND u.created_at >= v_since;

  SELECT count(DISTINCT pm.user_id) INTO v_paid_ever_users
  FROM public.payments pm
  JOIN auth.users u ON u.id = pm.user_id
  WHERE pm.is_test = false AND pm.user_id IS NOT NULL
    AND coalesce(u.is_anonymous, false) = false
    AND pm.status IN ('captured', 'partially_refunded');

  SELECT coalesce(sum(pm.amount_paise), 0)::bigint,
         coalesce(sum(least(pm.amount_paise, coalesce(pm.refunded_amount_paise, 0))), 0)::bigint
  INTO v_gross_all, v_refunds_all
  FROM public.payments pm
  WHERE pm.is_test = false AND pm.status IN ('captured', 'partially_refunded', 'refunded');

  SELECT coalesce(sum(pm.amount_paise), 0)::bigint,
         coalesce(sum(least(pm.amount_paise, coalesce(pm.refunded_amount_paise, 0))), 0)::bigint
  INTO v_gross_period, v_refunds_period
  FROM public.payments pm
  WHERE pm.is_test = false AND pm.status IN ('captured', 'partially_refunded', 'refunded')
    AND pm.captured_at >= v_since;

  SELECT coalesce(sum(CASE WHEN p.billing_interval = 'year' THEN round(p.price_paise / 12.0)::int ELSE p.price_paise END), 0)::bigint,
         count(*)::bigint
  INTO v_mrr, v_active_autopay
  FROM public.subscriptions s JOIN public.plans p ON p.id = s.plan_id
  WHERE s.provider_mode = 'razorpay' AND s.status IN ('active', 'trialing')
    AND (s.current_period_end IS NULL OR s.current_period_end > now())
    AND coalesce(s.metadata ->> 'isTest', 'false') <> 'true'
    AND NOT EXISTS (
      SELECT 1 FROM public.payments pm WHERE pm.order_id = s.order_id AND pm.is_test = true
    );

  SELECT coalesce(sum(cost_paise), 0)::bigint INTO v_ai_cost_period FROM public.ai_usage WHERE created_at >= v_since;
  SELECT coalesce(sum(cost_paise), 0)::bigint INTO v_ai_cost_today FROM public.ai_usage WHERE created_at >= v_day_start_ist;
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
    'activeSubscriptions', v_active_autopay,
    'payingUsersAllTime', v_paid_ever_users,
    'conversionRatePercent', CASE WHEN v_total_users = 0 THEN 0 ELSE round(v_paid_ever_users::numeric * 100.0 / v_total_users, 2) END,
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
    'dailySeries', (SELECT jsonb_agg(jsonb_build_object(
        'date', to_char(d, 'YYYY-MM-DD'),
        'signups', (SELECT count(*) FROM auth.users u WHERE coalesce(u.is_anonymous, false) = false AND (u.created_at AT TIME ZONE 'Asia/Kolkata')::date = d),
        'revenuePaise', (SELECT coalesce(sum(greatest(0, amount_paise - coalesce(refunded_amount_paise, 0))), 0) FROM public.payments WHERE is_test = false AND status IN ('captured', 'partially_refunded', 'refunded') AND (captured_at AT TIME ZONE 'Asia/Kolkata')::date = d)
      ) ORDER BY d) FROM (
        SELECT generate_series((now() AT TIME ZONE 'Asia/Kolkata')::date - 13, (now() AT TIME ZONE 'Asia/Kolkata')::date, interval '1 day')::date AS d
      ) g)
  );
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.admin_overview(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_overview(integer) TO service_role;

CREATE SCHEMA IF NOT EXISTS supabase_migrations;
CREATE TABLE IF NOT EXISTS supabase_migrations.schema_migrations (
  version text PRIMARY KEY,
  statements text[],
  name text
);
INSERT INTO supabase_migrations.schema_migrations (version, name) VALUES ('20261221000012', 'admin_overview_truth_fix') ON CONFLICT (version) DO NOTHING;

NOTIFY pgrst, 'reload schema';
