-- Migration 10: align Pro plan feature bullet text with the 6 active MVP templates.
-- No prices or entitlements changed (prices live in plans.price_paise, untouched).
UPDATE public.plans
SET features = (
  SELECT jsonb_agg(
    CASE WHEN elem = '"All 15 templates (while plan is active)"'::jsonb
         THEN '"All active templates (6 curated MVP layouts at launch)"'::jsonb
         ELSE elem END
  )
  FROM jsonb_array_elements(features) AS elem
), updated_at = now()
WHERE code IN ('pro_monthly', 'pro_annual')
  AND features::text LIKE '%All 15 templates%';
