-- Migration 08: allow cover-letter-only export records and link them to cover_letters.
-- Applied to local development Postgres on 2026-12-21.

ALTER TABLE public.resume_exports ALTER COLUMN resume_id DROP NOT NULL;
ALTER TABLE public.resume_exports
  ADD COLUMN IF NOT EXISTS cover_letter_id uuid REFERENCES public.cover_letters(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS resume_exports_cover_letter_idx
  ON public.resume_exports(cover_letter_id)
  WHERE cover_letter_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS payment_events_next_attempt_idx
  ON public.payment_events(next_attempt_at)
  WHERE status IN ('queued', 'failed', 'processing');

NOTIFY pgrst, 'reload schema';
