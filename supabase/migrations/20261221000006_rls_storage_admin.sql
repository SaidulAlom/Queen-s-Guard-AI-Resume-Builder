-- QueensGuard Resume AI — migration 06: RLS, least-privilege grants, storage policies, views and admin metrics.

CREATE OR REPLACE FUNCTION public.current_aal()
RETURNS text LANGUAGE sql STABLE SET search_path = public, pg_catalog AS $$
  SELECT coalesce(
    nullif(current_setting('request.jwt.claim.aal', true), ''),
    nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'aal'
  );
$$;

-- Every application table is RLS-protected.
DO $$
DECLARE
  t text;
  tables text[] := ARRAY[
    'profiles','user_roles','consents','resume_templates','resumes','resume_versions','facts','uploads',
    'plans','subscriptions','orders','payments','payment_events','invoices','entitlements','ai_credit_ledger',
    'ai_usage','resume_exports','job_descriptions','ats_reports','cover_letters','coupons','coupon_redemptions',
    'referrals','refunds','support_tickets','notifications','audit_logs','app_settings','feature_flags','jobs','rate_limits'
  ];
BEGIN
  FOREACH t IN ARRAY tables LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL ON public.%I FROM anon, authenticated', t);
  END LOOP;
  -- Force updatable timestamps on tables that have updated_at (profiles was created in migration 02).
  FOREACH t IN ARRAY tables LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS set_updated_at ON public.%I', t);
    IF EXISTS (SELECT 1 FROM information_schema.columns c WHERE c.table_schema = 'public' AND c.table_name = t AND c.column_name = 'updated_at') THEN
      EXECUTE format('CREATE TRIGGER set_updated_at BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.set_updated_at()', t);
    END IF;
  END LOOP;
END;
$$;

REVOKE ALL ON public.plans, public.resume_templates FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO service_role;

-- Least-privilege table privileges for signed-in sessions (Supabase anonymous sessions also use role authenticated).
GRANT SELECT ON public.plans, public.resume_templates, public.feature_flags TO anon, authenticated;
GRANT SELECT ON public.app_settings TO anon, authenticated;

GRANT SELECT, INSERT, UPDATE ON public.profiles TO authenticated;
GRANT SELECT ON public.user_roles, public.consents, public.resume_versions, public.uploads TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.resumes TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.facts, public.job_descriptions, public.cover_letters TO authenticated;
GRANT SELECT, INSERT ON public.ats_reports TO authenticated;
GRANT SELECT ON public.subscriptions, public.orders, public.payments, public.invoices, public.entitlements,
  public.ai_credit_ledger, public.ai_usage, public.resume_exports, public.coupon_redemptions,
  public.referrals, public.refunds, public.support_tickets, public.notifications TO authenticated;
-- Deliberately NO client grants on payments writes, orders writes, entitlements, credits, user_roles writes, coupons table,
-- payment_events, jobs, rate_limits or refund writes. RLS adds row-level ownership on top.

-- Policies: profiles & roles
CREATE POLICY profiles_owner_select ON public.profiles FOR SELECT TO authenticated USING (user_id = auth.uid());
CREATE POLICY profiles_owner_insert ON public.profiles FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid() AND id = auth.uid());
CREATE POLICY profiles_owner_update ON public.profiles FOR UPDATE TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

CREATE POLICY user_roles_owner_select ON public.user_roles FOR SELECT TO authenticated USING (user_id = auth.uid());
CREATE POLICY consents_owner_select ON public.consents FOR SELECT TO authenticated USING (user_id = auth.uid());

CREATE POLICY plans_public_active_select ON public.plans FOR SELECT TO anon, authenticated USING (active = true);
CREATE POLICY templates_public_active_select ON public.resume_templates FOR SELECT TO anon, authenticated USING (active = true);
CREATE POLICY flags_public_select ON public.feature_flags FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY settings_public_select ON public.app_settings FOR SELECT TO anon, authenticated USING (is_public = true);

-- Policies: resumes and children
CREATE POLICY resumes_owner_select ON public.resumes FOR SELECT TO authenticated USING (user_id = auth.uid());
CREATE POLICY resumes_owner_insert ON public.resumes FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid() AND EXISTS (SELECT 1 FROM public.resume_templates t WHERE t.id = template_id AND t.active = true));
CREATE POLICY resumes_owner_update ON public.resumes FOR UPDATE TO authenticated
  USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid() AND EXISTS (SELECT 1 FROM public.resume_templates t WHERE t.id = template_id AND t.active = true));

CREATE POLICY versions_owner_select ON public.resume_versions FOR SELECT TO authenticated
  USING (user_id = auth.uid() AND public.owns_resume_any_state(resume_id));
CREATE POLICY facts_owner_all ON public.facts FOR ALL TO authenticated
  USING (user_id = auth.uid() AND public.owns_resume_any_state(resume_id))
  WITH CHECK (user_id = auth.uid() AND public.owns_resume_any_state(resume_id));
CREATE POLICY uploads_owner_select ON public.uploads FOR SELECT TO authenticated USING (user_id = auth.uid());

CREATE POLICY covers_owner_all ON public.cover_letters FOR ALL TO authenticated
  USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid() AND (resume_id IS NULL OR public.owns_resume_any_state(resume_id)));
CREATE POLICY jd_owner_all ON public.job_descriptions FOR ALL TO authenticated
  USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
CREATE POLICY ats_owner_select ON public.ats_reports FOR SELECT TO authenticated USING (user_id = auth.uid());
CREATE POLICY ats_owner_insert ON public.ats_reports FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid() AND (resume_id IS NULL OR public.owns_resume_any_state(resume_id)));

-- Policies: billing, credits and history (read-only for owner)
CREATE POLICY subs_owner_select ON public.subscriptions FOR SELECT TO authenticated USING (user_id = auth.uid());
CREATE POLICY orders_owner_select ON public.orders FOR SELECT TO authenticated USING (user_id = auth.uid());
CREATE POLICY payments_owner_select ON public.payments FOR SELECT TO authenticated USING (user_id = auth.uid());
CREATE POLICY invoices_owner_select ON public.invoices FOR SELECT TO authenticated USING (user_id = auth.uid());
CREATE POLICY entitlements_owner_select ON public.entitlements FOR SELECT TO authenticated USING (user_id = auth.uid());
CREATE POLICY ledger_owner_select ON public.ai_credit_ledger FOR SELECT TO authenticated USING (user_id = auth.uid());
CREATE POLICY ai_usage_owner_select ON public.ai_usage FOR SELECT TO authenticated USING (user_id = auth.uid());
CREATE POLICY exports_owner_select ON public.resume_exports FOR SELECT TO authenticated USING (user_id = auth.uid());
CREATE POLICY coupon_redemptions_owner_select ON public.coupon_redemptions FOR SELECT TO authenticated USING (user_id = auth.uid());
CREATE POLICY referrals_owner_select ON public.referrals FOR SELECT TO authenticated USING (referrer_id = auth.uid() OR referred_id = auth.uid());
CREATE POLICY refunds_owner_select ON public.refunds FOR SELECT TO authenticated USING (user_id = auth.uid());

-- Support & notifications
CREATE POLICY tickets_owner_select ON public.support_tickets FOR SELECT TO authenticated USING (user_id = auth.uid());
CREATE POLICY notifications_owner_select ON public.notifications FOR SELECT TO authenticated USING (user_id = auth.uid());
CREATE POLICY audit_admin_aal2_select ON public.audit_logs FOR SELECT TO authenticated
  USING (public.is_admin() AND public.current_aal() = 'aal2');
GRANT SELECT ON public.audit_logs TO authenticated;

-- Private Storage buckets and policies. Uploads/exports are written by server only; signed URLs are minted by server.
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES
  ('resume-imports', 'resume-imports', false, 5242880, ARRAY['application/pdf', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document']),
  ('exports', 'exports', false, 20971520, ARRAY['application/pdf', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document']),
  ('invoices', 'invoices', false, 5242880, ARRAY['application/pdf'])
ON CONFLICT (id) DO UPDATE SET public = false, file_size_limit = EXCLUDED.file_size_limit, allowed_mime_types = EXCLUDED.allowed_mime_types;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_tables WHERE schemaname = 'storage' AND tablename = 'objects') THEN
    IF NOT (SELECT rowsecurity FROM pg_tables WHERE schemaname = 'storage' AND tablename = 'objects') THEN
      ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
    END IF;
    EXECUTE 'DROP POLICY IF EXISTS qg_owner_read_private_exports_imports ON storage.objects';
    EXECUTE $sql$CREATE POLICY qg_owner_read_private_exports_imports ON storage.objects FOR SELECT TO authenticated
      USING (
        bucket_id IN ('resume-imports', 'exports')
        AND (storage.foldername(name))[1] = auth.uid()::text
      )$sql$;
    EXECUTE 'REVOKE INSERT, UPDATE, DELETE ON storage.objects FROM anon, authenticated';
    EXECUTE 'GRANT SELECT ON storage.objects TO authenticated';
    IF EXISTS (SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'storage' AND p.proname = 'foldername') THEN
      EXECUTE 'GRANT EXECUTE ON FUNCTION storage.foldername(text) TO authenticated, service_role';
    END IF;
  END IF;
END;
$$;

-- Compatibility read-only views using PRD naming, mapped to canonical prompt-named tables. security_invoker preserves RLS.
CREATE OR REPLACE VIEW public.products WITH (security_invoker = true) AS
  SELECT id, code, kind, price_paise, currency, billing_interval AS interval, razorpay_plan_id, entitlements, active, created_at, updated_at FROM public.plans;
CREATE OR REPLACE VIEW public.templates WITH (security_invoker = true) AS
  SELECT id, slug, name, class, tier, active, config, description, created_at, updated_at FROM public.resume_templates;
CREATE OR REPLACE VIEW public.credit_ledger WITH (security_invoker = true) AS
  SELECT id, user_id, delta, pool, reason, request_id, expires_at, created_at, updated_at FROM public.ai_credit_ledger;
CREATE OR REPLACE VIEW public.ai_requests WITH (security_invoker = true) AS
  SELECT id, user_id, task, provider, model, tokens_in, tokens_out, cost_paise, latency_ms, status, created_at, updated_at FROM public.ai_usage;
CREATE OR REPLACE VIEW public.analyses WITH (security_invoker = true) AS
  SELECT id, resume_id, job_description_id, score, breakdown, scoring_version, created_at, updated_at FROM public.ats_reports;

GRANT SELECT ON public.products, public.templates TO anon, authenticated;
GRANT SELECT ON public.credit_ledger, public.ai_requests, public.analyses TO authenticated;
GRANT SELECT ON public.products, public.templates, public.credit_ledger, public.ai_requests, public.analyses TO service_role;

-- Aggregate, database-derived business metrics. Excludes test-mode payments and one-time sales from MRR.
CREATE OR REPLACE FUNCTION public.admin_overview(p_days integer DEFAULT 30)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_catalog AS $$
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
BEGIN
  SELECT count(*), count(*) FILTER (WHERE created_at >= v_since) INTO v_total_users, v_new_users FROM public.profiles;
  SELECT count(*) INTO v_pay_users_period FROM public.profiles pr WHERE pr.created_at >= v_since AND EXISTS (
    SELECT 1 FROM public.payments pm WHERE pm.user_id = pr.user_id AND pm.status IN ('captured', 'partially_refunded', 'refunded') AND pm.is_test = false
  );
  SELECT count(DISTINCT user_id) INTO v_paid_ever_users FROM public.payments WHERE is_test = false AND user_id IS NOT NULL AND status IN ('captured', 'partially_refunded');
  SELECT coalesce(sum(amount_paise), 0)::bigint INTO v_gross_period FROM public.payments WHERE is_test = false AND captured_at >= v_since AND status IN ('captured', 'partially_refunded', 'refunded');
  SELECT coalesce(sum(amount_paise), 0)::bigint INTO v_refunds_period FROM public.refunds WHERE status = 'processed' AND updated_at >= v_since;
  SELECT coalesce(sum(amount_paise), 0)::bigint INTO v_gross_all FROM public.payments WHERE is_test = false AND status IN ('captured', 'partially_refunded', 'refunded');
  SELECT coalesce(sum(amount_paise), 0)::bigint INTO v_refunds_all FROM public.refunds WHERE status = 'processed';

  SELECT coalesce(sum(CASE WHEN p.billing_interval = 'year' THEN round(p.price_paise / 12.0)::int ELSE p.price_paise END), 0)::bigint,
         count(*)::bigint
  INTO v_mrr, v_active_subs
  FROM public.subscriptions s JOIN public.plans p ON p.id = s.plan_id
  WHERE s.provider_mode = 'razorpay' AND s.status IN ('active', 'trialing')
    AND (s.current_period_end IS NULL OR s.current_period_end > now());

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
    'dailySeries', (SELECT jsonb_agg(jsonb_build_object('date', to_char(d, 'YYYY-MM-DD'), 'signups', (SELECT count(*) FROM public.profiles WHERE created_at::date = d), 'revenuePaise', (SELECT coalesce(sum(amount_paise), 0) FROM public.payments WHERE is_test = false AND status IN ('captured', 'partially_refunded', 'refunded') AND captured_at::date = d)) ORDER BY d) FROM (SELECT generate_series(current_date - 13, current_date, interval '1 day')::date AS d) g)
  );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.admin_overview(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_overview(integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.current_aal() TO anon, authenticated, service_role;

-- PostgREST schema cache refresh on hosted/local environments.
NOTIFY pgrst, 'reload schema';
