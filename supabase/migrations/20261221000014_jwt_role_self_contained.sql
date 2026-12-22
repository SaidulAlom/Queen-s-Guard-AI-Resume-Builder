-- Migration 14: make public.jwt_role() self-contained from PostgREST JWT GUCs only.
--
-- Background: auth.role() itself only reads request.jwt.claim.role and request.jwt.claims.
-- Calling auth.role() as a fallback inside public.jwt_role() (SECURITY INVOKER, LANGUAGE sql) caused
-- PostgreSQL's SQL inliner to re-parse `auth.role()` under the CALLING role. On databases where the
-- GoTrue-created `auth` schema is not granted USAGE to anon/authenticated/service_role, that raised
-- 42501 `permission denied for schema auth` — even when the first coalesce arguments were non-null.
-- That broke trigger functions like protect_profile_fields -> is_service_role() during:
--   DELETE /api/account (7-day deletion schedule) and POST /api/account (cancel_deletion).
--
-- Fix: read the exact same two JWT GUCs directly in jwt_role(), never touching the auth schema.
-- Behaviour is identical to `auth.role()`'s fallback, with zero schema-auth privilege coupling.

CREATE OR REPLACE FUNCTION public.jwt_role()
RETURNS text
LANGUAGE sql
STABLE
SET search_path = public, pg_catalog
AS $$
  SELECT coalesce(
    nullif(current_setting('request.jwt.claim.role', true), ''),
    nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role'
  );
$$;

REVOKE EXECUTE ON FUNCTION public.jwt_role() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.jwt_role() TO anon, authenticated, service_role;
