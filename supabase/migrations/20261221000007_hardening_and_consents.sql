-- Migration 07: active consent uniqueness and owner index for non-deleted resumes.
-- Client roles have SELECT-only on consents; grants/withdrawals run through the server API.
CREATE UNIQUE INDEX IF NOT EXISTS consents_one_active_per_purpose_provider_idx
  ON public.consents (user_id, purpose, coalesce(provider, ''))
  WHERE withdrawn_at IS NULL;

CREATE INDEX IF NOT EXISTS resumes_active_owner_idx ON public.resumes (user_id, updated_at DESC) WHERE deleted_at IS NULL;

NOTIFY pgrst, 'reload schema';

-- Compatibility view for operational reads (service_role only; backed by payment_events RLS).
CREATE OR REPLACE VIEW public.webhook_events WITH (security_invoker = true) AS
  SELECT id, event_id, event_type, razorpay_payment_id, razorpay_order_id, razorpay_subscription_id,
         status, attempts, next_attempt_at, processed_at, error_code, signature_verified, created_at
  FROM public.payment_events;
REVOKE ALL ON public.webhook_events FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.webhook_events TO service_role;
NOTIFY pgrst, 'reload schema';
