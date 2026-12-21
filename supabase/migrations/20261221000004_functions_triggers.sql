-- QueensGuard Resume AI — migration 04: authorization helpers, lifecycle triggers, credits, rate limits and jobs.

ALTER TABLE public.orders
  ADD CONSTRAINT orders_coupon_fkey FOREIGN KEY (coupon_id) REFERENCES public.coupons(id) ON DELETE SET NULL;
ALTER TABLE public.orders
  ADD CONSTRAINT orders_referral_fkey FOREIGN KEY (referral_id) REFERENCES public.referrals(id) ON DELETE SET NULL;
ALTER TABLE public.referrals
  ADD CONSTRAINT referrals_reward_fk FOREIGN KEY (reward_request_id) REFERENCES public.ai_credit_ledger(request_id) ON DELETE SET NULL;

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
  SELECT auth.uid() IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.user_roles ur WHERE ur.user_id = auth.uid() AND ur.role = 'admin'
  );
$$;

CREATE OR REPLACE FUNCTION public.is_support_or_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
  SELECT auth.uid() IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.user_roles ur WHERE ur.user_id = auth.uid() AND ur.role IN ('support', 'admin')
  );
$$;

CREATE OR REPLACE FUNCTION public.owns_resume(p_resume_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
  SELECT p_resume_id IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.resumes r
    WHERE r.id = p_resume_id AND r.user_id = auth.uid() AND r.deleted_at IS NULL
  );
$$;

CREATE OR REPLACE FUNCTION public.owns_resume_any_state(p_resume_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
  SELECT p_resume_id IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.resumes r WHERE r.id = p_resume_id AND r.user_id = auth.uid()
  );
$$;

CREATE OR REPLACE FUNCTION public.has_entitlement(p_user_id uuid, p_feature text, p_resume_id uuid DEFAULT NULL)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.entitlements e
    WHERE e.user_id = p_user_id
      AND e.feature = p_feature
      AND e.revoked_at IS NULL
      AND e.starts_at <= now()
      AND (e.expires_at IS NULL OR e.expires_at > now())
      AND (e.resume_id IS NULL OR (p_resume_id IS NOT NULL AND e.resume_id = p_resume_id))
  );
$$;

REVOKE EXECUTE ON FUNCTION public.is_admin(), public.is_support_or_admin(), public.owns_resume(uuid), public.owns_resume_any_state(uuid)
  FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_admin(), public.is_support_or_admin(), public.owns_resume(uuid), public.owns_resume_any_state(uuid)
  TO anon, authenticated, service_role;
REVOKE EXECUTE ON FUNCTION public.has_entitlement(uuid, text, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.has_entitlement(uuid, text, uuid) TO service_role;

-- Protect profile fields that carry security, billing or retention state.
CREATE OR REPLACE FUNCTION public.protect_profile_fields()
RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_catalog AS $$
BEGIN
  IF NEW.user_id <> OLD.user_id OR NEW.id <> OLD.id OR NEW.referral_code <> OLD.referral_code THEN
    RAISE EXCEPTION 'PROFILE_IMMUTABLE_FIELD' USING ERRCODE = '42501';
  END IF;
  IF NOT public.is_service_role() THEN
    IF NEW.status <> OLD.status OR NEW.deletion_requested_at IS DISTINCT FROM OLD.deletion_requested_at
      OR NEW.scheduled_deletion_at IS DISTINCT FROM OLD.scheduled_deletion_at
      OR NEW.referred_by IS DISTINCT FROM OLD.referred_by OR NEW.guest_expires_at IS DISTINCT FROM OLD.guest_expires_at THEN
      RAISE EXCEPTION 'PROFILE_PROTECTED_FIELD' USING ERRCODE = '42501';
    END IF;
  END IF;
  IF OLD.age_confirmed AND NOT NEW.age_confirmed THEN
    RAISE EXCEPTION 'AGE_CONFIRMATION_REQUIRED' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER profiles_protect_fields BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.protect_profile_fields();

CREATE OR REPLACE FUNCTION public.prevent_audit_mutation()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'AUDIT_LOG_APPEND_ONLY' USING ERRCODE = '42501';
END;
$$;
CREATE TRIGGER audit_logs_immutable BEFORE UPDATE OR DELETE ON public.audit_logs
  FOR EACH ROW EXECUTE FUNCTION public.prevent_audit_mutation();

-- New users, guest conversion, roles and purpose-specific welcome jobs.
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_catalog AS $$
DECLARE
  v_code text;
  v_name text;
BEGIN
  v_name := left(coalesce(NEW.raw_user_meta_data ->> 'full_name', NEW.raw_user_meta_data ->> 'name', ''), 100);
  FOR i IN 1..5 LOOP
    v_code := upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10));
    BEGIN
      INSERT INTO public.profiles (id, user_id, name, referral_code, age_confirmed, guest_expires_at)
      VALUES (
        NEW.id, NEW.id, v_name, v_code,
        coalesce((NEW.raw_user_meta_data ->> 'age_confirmed')::boolean, false),
        CASE WHEN coalesce(NEW.is_anonymous, false) THEN now() + interval '30 days' ELSE NULL END
      )
      ON CONFLICT (user_id) DO NOTHING;
      EXIT;
    EXCEPTION WHEN unique_violation THEN
      IF EXISTS (SELECT 1 FROM public.profiles WHERE user_id = NEW.id) THEN EXIT; END IF;
    END;
  END LOOP;

  INSERT INTO public.user_roles (user_id, role) VALUES (NEW.id, 'user') ON CONFLICT (user_id, role) DO NOTHING;

  IF coalesce(NEW.is_anonymous, false) THEN
    INSERT INTO public.ai_credit_ledger (user_id, delta, pool, reason, request_id)
    VALUES (NEW.id, 5, 'light', 'guest_allowance', 'signup:' || NEW.id::text || ':guest')
    ON CONFLICT (request_id) DO NOTHING;
  ELSE
    INSERT INTO public.ai_credit_ledger (user_id, delta, pool, reason, request_id)
    VALUES (NEW.id, 15, 'light', 'free_signup_allowance', 'signup:' || NEW.id::text || ':free')
    ON CONFLICT (request_id) DO NOTHING;
  END IF;

  IF NEW.email_confirmed_at IS NOT NULL AND NOT coalesce(NEW.is_anonymous, false) THEN
    INSERT INTO public.jobs (type, payload, dedupe_key, priority)
    VALUES ('send_welcome', jsonb_build_object('userId', NEW.id), 'welcome:' || NEW.id::text, 40)
    ON CONFLICT (dedupe_key) DO NOTHING;
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.handle_user_transition()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_catalog AS $$
BEGIN
  IF OLD.is_anonymous = true AND NEW.is_anonymous = false THEN
    UPDATE public.profiles SET guest_expires_at = NULL, updated_at = now() WHERE user_id = NEW.id;
    -- Top up the 5 guest credits by 10 once so lifetime free signup allowance is exactly 15.
    INSERT INTO public.ai_credit_ledger (user_id, delta, pool, reason, request_id)
    VALUES (NEW.id, 10, 'light', 'guest_conversion_topup', 'signup:' || NEW.id::text || ':free-topup')
    ON CONFLICT (request_id) DO NOTHING;
  END IF;
  IF NEW.email_confirmed_at IS NOT NULL AND NOT coalesce(NEW.is_anonymous, false) AND OLD.email_confirmed_at IS NULL THEN
    INSERT INTO public.jobs (type, payload, dedupe_key, priority)
    VALUES ('send_welcome', jsonb_build_object('userId', NEW.id), 'welcome:' || NEW.id::text, 40)
    ON CONFLICT (dedupe_key) DO NOTHING;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();
DROP TRIGGER IF EXISTS on_auth_user_transition ON auth.users;
CREATE TRIGGER on_auth_user_transition AFTER UPDATE ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_user_transition();

REVOKE EXECUTE ON FUNCTION public.handle_new_user(), public.handle_user_transition(), public.protect_profile_fields(), public.prevent_audit_mutation()
  FROM PUBLIC, anon, authenticated, service_role;

-- Resume ownership and Free-plan quota protection. Service role bypasses for billing/admin workflows.
CREATE OR REPLACE FUNCTION public.user_resume_limit(p_user_id uuid)
RETURNS integer LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_catalog AS $$
  SELECT greatest(
    1,
    coalesce((SELECT (entitlements ->> 'resumeLimit')::int FROM public.plans WHERE code = 'free' LIMIT 1), 1),
    coalesce((
      SELECT max((p.entitlements ->> 'resumeLimit')::int)
      FROM public.subscriptions s
      JOIN public.plans p ON p.id = s.plan_id
      WHERE s.user_id = p_user_id
        AND s.status IN ('active', 'trialing')
        AND (s.current_period_end IS NULL OR s.current_period_end > now())
        AND (p.entitlements ->> 'resumeLimit') IS NOT NULL
    ), 0)
  );
$$;

CREATE OR REPLACE FUNCTION public.enforce_resume_quota()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_catalog AS $$
DECLARE
  v_count integer;
  v_limit integer;
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.user_id IS DISTINCT FROM OLD.user_id THEN
    RAISE EXCEPTION 'RESUME_OWNER_IMMUTABLE' USING ERRCODE = '42501';
  END IF;
  IF NEW.deleted_at IS NOT NULL OR public.is_service_role() THEN RETURN NEW; END IF;
  IF TG_OP = 'UPDATE' AND OLD.deleted_at IS NULL AND NEW.deleted_at IS NULL THEN RETURN NEW; END IF;
  PERFORM pg_advisory_xact_lock(hashtext('resume-quota:' || NEW.user_id::text));
  SELECT count(*) INTO v_count FROM public.resumes r WHERE r.user_id = NEW.user_id AND r.deleted_at IS NULL;
  v_limit := public.user_resume_limit(NEW.user_id);
  IF v_count >= v_limit THEN
    RAISE EXCEPTION 'RESUME_LIMIT_REACHED' USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER resumes_enforce_quota BEFORE INSERT OR UPDATE ON public.resumes
  FOR EACH ROW EXECUTE FUNCTION public.enforce_resume_quota();

-- Keep immutable snapshots; never keep more than 20 per resume.
CREATE OR REPLACE FUNCTION public.snapshot_resume()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_catalog AS $$
BEGIN
  INSERT INTO public.resume_versions (resume_id, user_id, version, title, content, design)
  VALUES (NEW.id, NEW.user_id, NEW.version, NEW.title, NEW.content, NEW.design)
  ON CONFLICT (resume_id, version) DO UPDATE
    SET title = EXCLUDED.title, content = EXCLUDED.content, design = EXCLUDED.design, updated_at = now();

  DELETE FROM public.resume_versions rv
  WHERE rv.resume_id = NEW.id
    AND rv.id NOT IN (
      SELECT inner_v.id FROM public.resume_versions inner_v
      WHERE inner_v.resume_id = NEW.id ORDER BY inner_v.version DESC, inner_v.created_at DESC LIMIT 20
    );
  RETURN NEW;
END;
$$;
CREATE TRIGGER resumes_snapshot_insert AFTER INSERT ON public.resumes
  FOR EACH ROW EXECUTE FUNCTION public.snapshot_resume();
CREATE TRIGGER resumes_snapshot_update AFTER UPDATE OF title, content, design ON public.resumes
  FOR EACH ROW EXECUTE FUNCTION public.snapshot_resume();

CREATE OR REPLACE FUNCTION public.save_resume(
  p_resume_id uuid,
  p_title text,
  p_content jsonb,
  p_design jsonb,
  p_paper text,
  p_expected_version integer
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_catalog AS $$
DECLARE
  v_row public.resumes%ROWTYPE;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'UNAUTHENTICATED' USING ERRCODE = '28000'; END IF;
  IF p_paper NOT IN ('A4', 'Letter') THEN RAISE EXCEPTION 'INVALID_PAPER' USING ERRCODE = '22023'; END IF;

  UPDATE public.resumes r
  SET title = coalesce(left(trim(p_title), 120), r.title),
      content = coalesce(p_content, r.content),
      design = coalesce(p_design, r.design),
      paper = coalesce(p_paper, r.paper),
      version = r.version + 1,
      last_edited_at = now(),
      updated_at = now()
  WHERE r.id = p_resume_id
    AND r.user_id = auth.uid()
    AND r.version = p_expected_version
    AND r.deleted_at IS NULL
  RETURNING r.* INTO v_row;

  IF NOT FOUND THEN
    IF EXISTS (SELECT 1 FROM public.resumes r WHERE r.id = p_resume_id AND r.user_id = auth.uid() AND r.deleted_at IS NULL) THEN
      RAISE EXCEPTION 'VERSION_CONFLICT' USING ERRCODE = '40001';
    END IF;
    RAISE EXCEPTION 'RESUME_NOT_FOUND' USING ERRCODE = 'P0002';
  END IF;

  RETURN jsonb_build_object('id', v_row.id, 'version', v_row.version, 'updatedAt', v_row.updated_at);
END;
$$;

-- Mark notifications read without granting clients UPDATE on all columns.
CREATE OR REPLACE FUNCTION public.mark_notification_read(p_notification_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_catalog AS $$
BEGIN
  UPDATE public.notifications SET read_at = coalesce(read_at, now()), updated_at = now()
  WHERE id = p_notification_id AND user_id = auth.uid();
END;
$$;

-- Ledger balance helper (ledger is immutable: corrections are compensating rows).
CREATE OR REPLACE FUNCTION public.credit_pool_balance(p_user_id uuid, p_pool text)
RETURNS integer LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_catalog AS $$
  SELECT coalesce(sum(l.delta), 0)::int FROM public.ai_credit_ledger l WHERE l.user_id = p_user_id AND l.pool = p_pool;
$$;

CREATE OR REPLACE FUNCTION public.reserve_ai_credits(
  p_user_id uuid,
  p_pool text,
  p_amount integer,
  p_request_id text
) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_catalog AS $$
DECLARE
  v_balance integer;
  v_key text := 'reserve:' || p_user_id::text || ':' || p_request_id;
BEGIN
  IF p_pool NOT IN ('light', 'deep') OR p_amount <= 0 THEN RAISE EXCEPTION 'INVALID_CREDIT_REQUEST' USING ERRCODE = '22023'; END IF;
  PERFORM pg_advisory_xact_lock(hashtext('credit:' || p_user_id::text || ':' || p_pool));
  IF EXISTS (SELECT 1 FROM public.ai_credit_ledger WHERE request_id = v_key) THEN
    RETURN public.credit_pool_balance(p_user_id, p_pool);
  END IF;
  v_balance := public.credit_pool_balance(p_user_id, p_pool);
  IF v_balance < p_amount THEN
    RAISE EXCEPTION 'INSUFFICIENT_CREDITS' USING ERRCODE = 'P0001';
  END IF;
  INSERT INTO public.ai_credit_ledger (user_id, delta, pool, reason, request_id)
  VALUES (p_user_id, -p_amount, p_pool, 'ai_reservation', v_key);
  RETURN v_balance - p_amount;
END;
$$;

CREATE OR REPLACE FUNCTION public.refund_ai_credits(
  p_user_id uuid,
  p_pool text,
  p_request_id text,
  p_reason text DEFAULT 'ai_failure_refund'
) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_catalog AS $$
DECLARE
  v_reserved integer;
  v_key text := 'refund:' || p_user_id::text || ':' || p_request_id;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('credit:' || p_user_id::text || ':' || p_pool));
  SELECT -l.delta INTO v_reserved FROM public.ai_credit_ledger l
  WHERE l.request_id = 'reserve:' || p_user_id::text || ':' || p_request_id AND l.user_id = p_user_id;
  IF v_reserved IS NOT NULL THEN
    INSERT INTO public.ai_credit_ledger (user_id, delta, pool, reason, request_id)
    VALUES (p_user_id, v_reserved, p_pool, left(p_reason, 60), v_key)
    ON CONFLICT (request_id) DO NOTHING;
  END IF;
  RETURN public.credit_pool_balance(p_user_id, p_pool);
END;
$$;

CREATE OR REPLACE FUNCTION public.grant_credit_pool(
  p_user_id uuid,
  p_pool text,
  p_amount integer,
  p_reason text,
  p_grant_key text
) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_catalog AS $$
BEGIN
  IF p_pool NOT IN ('light', 'deep') OR p_amount = 0 THEN RAISE EXCEPTION 'INVALID_CREDIT_REQUEST' USING ERRCODE = '22023'; END IF;
  PERFORM pg_advisory_xact_lock(hashtext('credit:' || p_user_id::text || ':' || p_pool));
  INSERT INTO public.ai_credit_ledger (user_id, delta, pool, reason, request_id)
  VALUES (p_user_id, p_amount, p_pool, left(p_reason, 60), left(p_grant_key, 180))
  ON CONFLICT (request_id) DO NOTHING;
  RETURN public.credit_pool_balance(p_user_id, p_pool);
END;
$$;

-- Monthly subscription allowances: idempotently set balance for a YYYY-MM period (unused credits do not roll over).
CREATE OR REPLACE FUNCTION public.refresh_user_credit_pool(
  p_user_id uuid,
  p_pool text,
  p_target integer,
  p_period_key text
) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_catalog AS $$
DECLARE
  v_balance integer;
  v_delta integer;
  v_key text := 'quota:' || p_user_id::text || ':' || left(p_period_key, 60) || ':' || p_pool;
BEGIN
  IF p_pool NOT IN ('light', 'deep') OR p_target < 0 THEN RAISE EXCEPTION 'INVALID_CREDIT_REQUEST' USING ERRCODE = '22023'; END IF;
  PERFORM pg_advisory_xact_lock(hashtext('credit:' || p_user_id::text || ':' || p_pool));
  IF EXISTS (SELECT 1 FROM public.ai_credit_ledger WHERE request_id = v_key) THEN
    RETURN public.credit_pool_balance(p_user_id, p_pool);
  END IF;
  v_balance := public.credit_pool_balance(p_user_id, p_pool);
  v_delta := p_target - v_balance;
  INSERT INTO public.ai_credit_ledger (user_id, delta, pool, reason, request_id)
  VALUES (p_user_id, v_delta, p_pool, 'monthly_quota_refresh', v_key)
  ON CONFLICT (request_id) DO NOTHING;
  RETURN public.credit_pool_balance(p_user_id, p_pool);
END;
$$;

-- Atomic global rate limiter. Callable by server service role only.
CREATE OR REPLACE FUNCTION public.check_rate_limit(
  p_key_hash text,
  p_limit integer,
  p_window_seconds integer
) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_catalog AS $$
DECLARE
  v_hits integer;
  v_start timestamptz;
BEGIN
  IF p_limit < 1 OR p_window_seconds < 1 OR length(p_key_hash) > 200 THEN
    RAISE EXCEPTION 'INVALID_RATE_LIMIT_PARAMS' USING ERRCODE = '22023';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtext('rate:' || p_key_hash));
  SELECT r.hits, r.window_start INTO v_hits, v_start FROM public.rate_limits r WHERE r.key_hash = p_key_hash FOR UPDATE;
  IF NOT FOUND OR v_start <= now() - make_interval(secs => p_window_seconds) THEN
    INSERT INTO public.rate_limits (key_hash, window_start, expires_at, hits)
    VALUES (p_key_hash, now(), now() + make_interval(secs => p_window_seconds), 1)
    ON CONFLICT (key_hash) DO UPDATE
      SET window_start = now(), expires_at = now() + make_interval(secs => p_window_seconds), hits = 1, updated_at = now();
    RETURN 1 <= p_limit;
  END IF;
  UPDATE public.rate_limits r SET hits = r.hits + 1, updated_at = now() WHERE r.key_hash = p_key_hash RETURNING r.hits INTO v_hits;
  RETURN v_hits <= p_limit;
END;
$$;

-- Transactional job queue helpers (never place resume text or prompts in payload).
CREATE OR REPLACE FUNCTION public.claim_due_jobs(p_limit integer DEFAULT 20, p_worker text DEFAULT 'cron-worker')
RETURNS SETOF public.jobs
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_catalog AS $$
BEGIN
  RETURN QUERY
  WITH candidates AS (
    SELECT j.id FROM public.jobs j
    WHERE (j.status = 'queued' AND j.run_at <= now())
       OR (j.status = 'processing' AND j.locked_at < now() - interval '10 minutes')
    ORDER BY j.priority ASC, j.run_at ASC
    FOR UPDATE SKIP LOCKED
    LIMIT GREATEST(1, LEAST(p_limit, 100))
  )
  UPDATE public.jobs j
  SET status = 'processing', attempts = j.attempts + 1, locked_at = now(), locked_by = left(p_worker, 80), updated_at = now()
  FROM candidates c WHERE j.id = c.id
  RETURNING j.*;
END;
$$;

CREATE OR REPLACE FUNCTION public.complete_job(p_job_id uuid, p_succeeded boolean, p_error_code text DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_catalog AS $$
DECLARE
  v_attempts integer;
  v_max integer;
  v_delay integer;
BEGIN
  SELECT j.attempts, j.max_attempts INTO v_attempts, v_max FROM public.jobs j WHERE j.id = p_job_id FOR UPDATE;
  IF NOT FOUND THEN RETURN; END IF;
  IF p_succeeded THEN
    UPDATE public.jobs SET status = 'succeeded', completed_at = now(), locked_at = NULL, locked_by = NULL, last_error_code = NULL, updated_at = now()
    WHERE id = p_job_id;
  ELSE
    v_delay := LEAST(3600, (15 * power(2, LEAST(GREATEST(v_attempts - 1, 0), 8)))::int);
    UPDATE public.jobs SET
      status = CASE WHEN v_attempts >= v_max THEN 'failed' ELSE 'queued' END,
      run_at = now() + make_interval(secs => v_delay),
      locked_at = NULL, locked_by = NULL,
      last_error_code = left(regexp_replace(coalesce(p_error_code, 'JOB_FAILED'), '[^A-Z0-9_]', '', 'g'), 60),
      completed_at = CASE WHEN v_attempts >= v_max THEN now() ELSE NULL END,
      updated_at = now()
    WHERE id = p_job_id;
  END IF;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.user_resume_limit(uuid), public.enforce_resume_quota(), public.snapshot_resume() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.save_resume(uuid, text, jsonb, jsonb, text, integer), public.mark_notification_read(uuid) TO authenticated, service_role;
REVOKE EXECUTE ON FUNCTION public.save_resume(uuid, text, jsonb, jsonb, text, integer), public.mark_notification_read(uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.credit_pool_balance(uuid, text), public.reserve_ai_credits(uuid, text, integer, text),
  public.refund_ai_credits(uuid, text, text, text), public.grant_credit_pool(uuid, text, integer, text, text),
  public.refresh_user_credit_pool(uuid, text, integer, text), public.check_rate_limit(text, integer, integer),
  public.claim_due_jobs(integer, text), public.complete_job(uuid, boolean, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.credit_pool_balance(uuid, text), public.reserve_ai_credits(uuid, text, integer, text),
  public.refund_ai_credits(uuid, text, text, text), public.grant_credit_pool(uuid, text, integer, text, text),
  public.refresh_user_credit_pool(uuid, text, integer, text), public.check_rate_limit(text, integer, integer),
  public.claim_due_jobs(integer, text), public.complete_job(uuid, boolean, text) TO service_role;
