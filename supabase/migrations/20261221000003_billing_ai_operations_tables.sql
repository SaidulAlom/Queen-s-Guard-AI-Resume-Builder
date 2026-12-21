-- QueensGuard Resume AI — migration 03: billing, AI, jobs, operations and canonical user-requested tables.

CREATE TABLE public.plans (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE,
  name text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('free', 'one_time', 'subscription')),
  price_paise integer NOT NULL CHECK (price_paise >= 0),
  currency text NOT NULL DEFAULT 'INR' CHECK (char_length(currency) = 3),
  billing_interval text CHECK (billing_interval IS NULL OR billing_interval IN ('month', 'year')),
  interval_count integer NOT NULL DEFAULT 1 CHECK (interval_count >= 1),
  duration_days integer,
  description text NOT NULL DEFAULT '',
  features jsonb NOT NULL DEFAULT '[]'::jsonb,
  entitlements jsonb NOT NULL DEFAULT '{}'::jsonb,
  highlight boolean NOT NULL DEFAULT false,
  razorpay_plan_id text,
  allow_fixed_term_pass boolean NOT NULL DEFAULT true,
  active boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 100,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX plans_active_sort_idx ON public.plans (active, sort_order);

CREATE TABLE public.subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  plan_id uuid REFERENCES public.plans(id) ON DELETE SET NULL,
  order_id uuid,
  provider_mode text NOT NULL DEFAULT 'razorpay' CHECK (provider_mode IN ('razorpay', 'fixed_term')),
  razorpay_subscription_id text UNIQUE,
  status text NOT NULL DEFAULT 'created' CHECK (status IN ('created', 'authenticated', 'active', 'trialing', 'pending', 'paused', 'halted', 'past_due', 'cancelled', 'completed', 'expired')),
  current_period_start timestamptz,
  current_period_end timestamptz,
  cancel_at_period_end boolean NOT NULL DEFAULT false,
  cancelled_at timestamptz,
  grace_until timestamptz,
  last_payment_event_at timestamptz,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX subscriptions_user_idx ON public.subscriptions (user_id, status);
CREATE INDEX subscriptions_period_end_idx ON public.subscriptions (current_period_end) WHERE status IN ('active', 'trialing', 'pending', 'past_due');
CREATE INDEX subscriptions_plan_idx ON public.subscriptions (plan_id);

CREATE TABLE public.orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE,
  plan_id uuid REFERENCES public.plans(id) ON DELETE SET NULL,
  razorpay_order_id text UNIQUE,
  receipt text NOT NULL UNIQUE,
  subtotal_paise integer NOT NULL CHECK (subtotal_paise >= 0),
  discount_paise integer NOT NULL DEFAULT 0 CHECK (discount_paise >= 0),
  amount_paise integer NOT NULL CHECK (amount_paise >= 0),
  currency text NOT NULL DEFAULT 'INR' CHECK (char_length(currency) = 3),
  coupon_id uuid,
  referral_id uuid,
  resume_id uuid REFERENCES public.resumes(id) ON DELETE SET NULL,
  checkout_kind text NOT NULL DEFAULT 'one_time' CHECK (checkout_kind IN ('one_time', 'fixed_term')),
  access_days integer,
  access_starts_at timestamptz,
  access_until timestamptz,
  entitlements_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL DEFAULT 'created' CHECK (status IN ('created', 'attempted', 'paid', 'failed', 'refunded', 'partially_refunded', 'cancelled', 'expired')),
  idempotency_key text,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  gateway_created_at timestamptz,
  paid_at timestamptz,
  downloaded_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX orders_user_idempotency_uidx ON public.orders (user_id, idempotency_key) WHERE idempotency_key IS NOT NULL;
CREATE INDEX orders_user_idx ON public.orders (user_id, created_at DESC);
CREATE INDEX orders_status_idx ON public.orders (status, created_at DESC);

CREATE TABLE public.payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  order_id uuid REFERENCES public.orders(id) ON DELETE SET NULL,
  subscription_id uuid REFERENCES public.subscriptions(id) ON DELETE SET NULL,
  razorpay_payment_id text NOT NULL UNIQUE,
  razorpay_order_id text,
  razorpay_subscription_id text,
  method text,
  status text NOT NULL DEFAULT 'created' CHECK (status IN ('created', 'authorized', 'captured', 'failed', 'refunded', 'partially_refunded')),
  amount_paise integer NOT NULL CHECK (amount_paise >= 0),
  refunded_amount_paise integer NOT NULL DEFAULT 0 CHECK (refunded_amount_paise >= 0),
  fee_paise integer,
  tax_paise integer,
  currency text NOT NULL DEFAULT 'INR',
  is_test boolean NOT NULL DEFAULT false,
  gateway_created_at timestamptz,
  captured_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX payments_user_idx ON public.payments (user_id, created_at DESC) WHERE user_id IS NOT NULL;
CREATE INDEX payments_order_idx ON public.payments (order_id);
CREATE INDEX payments_status_created_idx ON public.payments (status, created_at DESC);

-- Foreign key from subscriptions.order_id added after orders exists.
ALTER TABLE public.subscriptions
  ADD CONSTRAINT subscriptions_order_fkey FOREIGN KEY (order_id) REFERENCES public.orders(id) ON DELETE SET NULL;
CREATE INDEX subscriptions_order_idx ON public.subscriptions (order_id);

CREATE TABLE public.payment_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id text NOT NULL UNIQUE,
  event_type text NOT NULL,
  razorpay_payment_id text,
  razorpay_order_id text,
  razorpay_subscription_id text,
  gateway_created_at timestamptz,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  signature_verified boolean NOT NULL DEFAULT false,
  status text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'processing', 'processed', 'failed', 'ignored')),
  attempts integer NOT NULL DEFAULT 0,
  next_attempt_at timestamptz DEFAULT now(),
  processed_at timestamptz,
  error_code text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX payment_events_unprocessed_idx ON public.payment_events (created_at) WHERE processed_at IS NULL AND status <> 'ignored';

CREATE TABLE public.invoices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  payment_id uuid NOT NULL UNIQUE REFERENCES public.payments(id) ON DELETE RESTRICT,
  number text NOT NULL UNIQUE,
  financial_year text NOT NULL,
  sequence_number bigint NOT NULL CHECK (sequence_number >= 1),
  subtotal_paise integer NOT NULL,
  discount_paise integer NOT NULL DEFAULT 0,
  gst_paise integer NOT NULL DEFAULT 0,
  total_paise integer NOT NULL CHECK (total_paise >= 0),
  currency text NOT NULL DEFAULT 'INR',
  is_test boolean NOT NULL DEFAULT false,
  seller_details jsonb NOT NULL DEFAULT '{}'::jsonb,
  buyer_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  line_items jsonb NOT NULL DEFAULT '[]'::jsonb,
  pdf_path text,
  issued_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX invoices_user_idx ON public.invoices (user_id, issued_at DESC) WHERE user_id IS NOT NULL;
CREATE INDEX invoices_fy_idx ON public.invoices (financial_year, sequence_number);

CREATE TABLE public.entitlements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  source_type text NOT NULL CHECK (source_type IN ('order', 'subscription', 'plan_free', 'admin_grant', 'referral')),
  source_id text NOT NULL,
  feature text NOT NULL,
  plan_id uuid REFERENCES public.plans(id) ON DELETE SET NULL,
  resume_id uuid REFERENCES public.resumes(id) ON DELETE CASCADE,
  starts_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz,
  revoked_at timestamptz,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT entitlements_source_feature_unique UNIQUE NULLS NOT DISTINCT (source_type, source_id, feature, resume_id)
);
CREATE INDEX entitlements_user_active_idx ON public.entitlements (user_id, feature) WHERE revoked_at IS NULL;
CREATE INDEX entitlements_resume_idx ON public.entitlements (resume_id) WHERE resume_id IS NOT NULL;

CREATE TABLE public.ai_credit_ledger (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  delta integer NOT NULL,
  pool text NOT NULL DEFAULT 'light' CHECK (pool IN ('light', 'deep')),
  reason text NOT NULL,
  request_id text NOT NULL UNIQUE,
  expires_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ai_credit_ledger_user_pool_idx ON public.ai_credit_ledger (user_id, pool, created_at DESC);

CREATE TABLE public.ai_usage (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  task text NOT NULL,
  provider text NOT NULL,
  model text NOT NULL,
  model_tier text NOT NULL DEFAULT 'light' CHECK (model_tier IN ('light', 'deep')),
  prompt_version text,
  tokens_in integer NOT NULL DEFAULT 0 CHECK (tokens_in >= 0),
  tokens_out integer NOT NULL DEFAULT 0 CHECK (tokens_out >= 0),
  cost_paise integer NOT NULL DEFAULT 0 CHECK (cost_paise >= 0),
  latency_ms integer NOT NULL DEFAULT 0 CHECK (latency_ms >= 0),
  credits_used integer NOT NULL DEFAULT 0 CHECK (credits_used >= 0),
  pool text NOT NULL DEFAULT 'light' CHECK (pool IN ('light', 'deep')),
  status text NOT NULL DEFAULT 'processing' CHECK (status IN ('processing', 'success', 'failed', 'rejected', 'refunded')),
  request_id text NOT NULL,
  error_code text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, request_id)
);
CREATE INDEX ai_usage_created_cost_idx ON public.ai_usage (created_at, cost_paise);
CREATE INDEX ai_usage_user_created_idx ON public.ai_usage (user_id, created_at DESC);
CREATE INDEX ai_usage_task_idx ON public.ai_usage (task, created_at DESC);

CREATE TABLE public.resume_exports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE,
  resume_id uuid REFERENCES public.resumes(id) ON DELETE CASCADE,
  format text NOT NULL CHECK (format IN ('pdf', 'docx')),
  paper text NOT NULL DEFAULT 'A4' CHECK (paper IN ('A4', 'Letter')),
  template_slug text NOT NULL,
  storage_bucket text,
  storage_path text,
  file_name text NOT NULL,
  size_bytes integer NOT NULL CHECK (size_bytes >= 0),
  content_sha256 text,
  attested boolean NOT NULL DEFAULT false,
  attested_at timestamptz,
  downloaded_at timestamptz,
  expires_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX resume_exports_user_idx ON public.resume_exports (user_id, created_at DESC) WHERE user_id IS NOT NULL;
CREATE INDEX resume_exports_resume_idx ON public.resume_exports (resume_id);

CREATE TABLE public.job_descriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title text NOT NULL DEFAULT '',
  company text NOT NULL DEFAULT '',
  content text NOT NULL CHECK (char_length(content) <= 8000),
  keywords jsonb NOT NULL DEFAULT '{"required":[],"preferred":[]}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX job_descriptions_user_idx ON public.job_descriptions (user_id, created_at DESC);

CREATE TABLE public.ats_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE,
  resume_id uuid REFERENCES public.resumes(id) ON DELETE CASCADE,
  job_description_id uuid REFERENCES public.job_descriptions(id) ON DELETE SET NULL,
  jd_text text,
  score numeric(5,2) NOT NULL CHECK (score >= 0 AND score <= 100),
  score_label text NOT NULL DEFAULT 'general readiness',
  breakdown jsonb NOT NULL DEFAULT '[]'::jsonb,
  keyword_matches jsonb NOT NULL DEFAULT '[]'::jsonb,
  missing_keywords jsonb NOT NULL DEFAULT '[]'::jsonb,
  formatting_issues jsonb NOT NULL DEFAULT '[]'::jsonb,
  fixes jsonb NOT NULL DEFAULT '[]'::jsonb,
  scoring_version text NOT NULL DEFAULT 'ats-v1',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ats_reports_user_idx ON public.ats_reports (user_id, created_at DESC) WHERE user_id IS NOT NULL;
CREATE INDEX ats_reports_resume_idx ON public.ats_reports (resume_id, created_at DESC) WHERE resume_id IS NOT NULL;

CREATE TABLE public.cover_letters (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  resume_id uuid REFERENCES public.resumes(id) ON DELETE SET NULL,
  title text NOT NULL DEFAULT 'Untitled cover letter',
  company text NOT NULL DEFAULT '',
  role_title text NOT NULL DEFAULT '',
  tone text NOT NULL DEFAULT 'formal' CHECK (tone IN ('formal', 'friendly', 'confident', 'concise')),
  content text NOT NULL DEFAULT '',
  fact_ids text[] NOT NULL DEFAULT '{}',
  job_description_id uuid REFERENCES public.job_descriptions(id) ON DELETE SET NULL,
  version integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX cover_letters_user_idx ON public.cover_letters (user_id, updated_at DESC);

CREATE TABLE public.coupons (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE CHECK (code = upper(code)),
  type text NOT NULL CHECK (type IN ('percent', 'flat')),
  value integer NOT NULL CHECK (value > 0),
  min_amount_paise integer NOT NULL DEFAULT 0 CHECK (min_amount_paise >= 0),
  max_discount_paise integer CHECK (max_discount_paise IS NULL OR max_discount_paise >= 0),
  max_redemptions integer CHECK (max_redemptions IS NULL OR max_redemptions >= 1),
  per_user_limit integer NOT NULL DEFAULT 1 CHECK (per_user_limit >= 1),
  times_redeemed integer NOT NULL DEFAULT 0 CHECK (times_redeemed >= 0),
  applies_to_codes text[],
  starts_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (type <> 'percent' OR (value <= 100 AND min_amount_paise >= 0))
);
CREATE INDEX coupons_active_idx ON public.coupons (active, expires_at);

CREATE TABLE public.coupon_redemptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  coupon_id uuid NOT NULL REFERENCES public.coupons(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'reserved' CHECK (status IN ('reserved', 'redeemed', 'released')),
  reserved_at timestamptz NOT NULL DEFAULT now(),
  redeemed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (coupon_id, user_id, order_id)
);
CREATE UNIQUE INDEX coupon_redemptions_active_order_uidx ON public.coupon_redemptions (order_id) WHERE status <> 'released';
CREATE INDEX coupon_redemptions_coupon_idx ON public.coupon_redemptions (coupon_id, status);

CREATE TABLE public.referrals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  referrer_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  referred_id uuid NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'qualified', 'rewarded', 'rejected')),
  reward_credits integer NOT NULL DEFAULT 30 CHECK (reward_credits >= 0),
  reward_request_id text UNIQUE,
  first_order_id uuid REFERENCES public.orders(id) ON DELETE SET NULL,
  refund_hold_until timestamptz,
  qualified_at timestamptz,
  rewarded_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (referrer_id <> referred_id)
);
CREATE INDEX referrals_referrer_idx ON public.referrals (referrer_id, created_at DESC);
CREATE INDEX referrals_hold_idx ON public.referrals (refund_hold_until) WHERE status = 'qualified';

CREATE TABLE public.refunds (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  payment_id uuid NOT NULL REFERENCES public.payments(id) ON DELETE RESTRICT,
  order_id uuid REFERENCES public.orders(id) ON DELETE SET NULL,
  user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  razorpay_refund_id text UNIQUE,
  amount_paise integer NOT NULL CHECK (amount_paise > 0),
  reason text NOT NULL CHECK (char_length(reason) BETWEEN 3 AND 1000),
  status text NOT NULL DEFAULT 'requested' CHECK (status IN ('requested', 'approved', 'processing', 'processed', 'rejected', 'failed')),
  auto_approved boolean NOT NULL DEFAULT false,
  actor_id uuid,
  decided_at timestamptz,
  gateway_refunded_at timestamptz,
  failure_reason_code text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX refunds_user_idx ON public.refunds (user_id, created_at DESC) WHERE user_id IS NOT NULL;
CREATE INDEX refunds_payment_idx ON public.refunds (payment_id, status);
CREATE INDEX refunds_status_idx ON public.refunds (status, created_at DESC);

CREATE TABLE public.support_tickets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  contact_email text,
  name text NOT NULL DEFAULT '',
  category text NOT NULL DEFAULT 'general' CHECK (category IN ('general', 'billing', 'refund', 'technical', 'privacy', 'grievance')),
  subject text NOT NULL CHECK (char_length(subject) BETWEEN 3 AND 160),
  message text NOT NULL CHECK (char_length(message) BETWEEN 10 AND 4000),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'in_progress', 'waiting_on_user', 'resolved', 'closed')),
  priority text NOT NULL DEFAULT 'normal' CHECK (priority IN ('low', 'normal', 'high')),
  assigned_to uuid,
  admin_reply text,
  replied_at timestamptz,
  resolved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX support_tickets_user_idx ON public.support_tickets (user_id, created_at DESC) WHERE user_id IS NOT NULL;
CREATE INDEX support_tickets_status_idx ON public.support_tickets (status, created_at DESC);

CREATE TABLE public.notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  type text NOT NULL,
  title text NOT NULL,
  body text NOT NULL,
  href text,
  read_at timestamptz,
  email_sent_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX notifications_user_idx ON public.notifications (user_id, created_at DESC);

CREATE TABLE public.audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id uuid,
  actor_type text NOT NULL DEFAULT 'system' CHECK (actor_type IN ('user', 'admin', 'system', 'webhook')),
  action text NOT NULL,
  target_type text,
  target_id text,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  request_id text,
  ip_hash text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX audit_logs_created_idx ON public.audit_logs (created_at DESC);
CREATE INDEX audit_logs_action_idx ON public.audit_logs (action, created_at DESC);

CREATE TABLE public.app_settings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  key text NOT NULL UNIQUE,
  value jsonb NOT NULL,
  is_public boolean NOT NULL DEFAULT false,
  description text NOT NULL DEFAULT '',
  updated_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.feature_flags (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  key text NOT NULL UNIQUE,
  enabled boolean NOT NULL DEFAULT true,
  description text NOT NULL DEFAULT '',
  rollout_percent integer NOT NULL DEFAULT 100 CHECK (rollout_percent BETWEEN 0 AND 100),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  type text NOT NULL,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  dedupe_key text UNIQUE,
  run_at timestamptz NOT NULL DEFAULT now(),
  status text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'processing', 'succeeded', 'failed', 'cancelled')),
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  max_attempts integer NOT NULL DEFAULT 5 CHECK (max_attempts >= 1),
  locked_at timestamptz,
  locked_by text,
  last_error_code text,
  completed_at timestamptz,
  priority integer NOT NULL DEFAULT 100,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX jobs_due_idx ON public.jobs (status, run_at, priority) WHERE status IN ('queued', 'processing');

CREATE TABLE public.rate_limits (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  key_hash text NOT NULL UNIQUE,
  window_start timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT now(),
  hits integer NOT NULL DEFAULT 1 CHECK (hits >= 1),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX rate_limits_expiry_idx ON public.rate_limits (expires_at);
