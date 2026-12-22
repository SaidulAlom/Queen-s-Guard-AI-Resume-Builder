# Security & Privacy Runbook

Scope: QueensGuard Resume AI (`resume.queensguard.tech`, Next.js 16 + Supabase Postgres/Auth/Storage, Razorpay, Resend, AI providers Gemini/OpenAI/Anthropic).
Audience: on-call engineer, admin operator, grievance officer. **No personal resume content may be pasted into tickets, chat logs, Slack or git commits.**

---

## 1. Secrets and credentials hygiene

1. **Never commit real env files.** `.gitignore` blocks `.env` and `.env.*` except `.env.example`. Secrets only live in:
   - Vercel Project Settings → Environment Variables (`Production` scope vs `Preview` scope — **do not give Preview `RAZORPAY_*` live keys or production `SUPABASE_SERVICE_ROLE_KEY`**; use Razorpay `rzp_test_` keys and a separate staging Supabase project for previews).
   - GitHub Actions Secrets (only dummy placeholders are used in `.github/workflows/ci.yml`).
2. **Public vs server keys:**
   - Public (browser-safe only): `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` (anon or `sb_publishable_...` — protected by RLS), `NEXT_PUBLIC_SITE_URL`, `NEXT_PUBLIC_TURNSTILE_SITE_KEY`, `GOOGLE_OAUTH_ENABLED` (note: `GOOGLE_OAUTH_ENABLED` is public/read via `src/lib/env.ts`).
   - Server-only (`getServerEnv()` in `src/lib/env.ts`): `SUPABASE_SERVICE_ROLE_KEY` (`sb_secret_...` or service_role JWT — bypasses RLS), `SUPABASE_DB_URL`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, `RESEND_API_KEY`, `CRON_SECRET`, `LOCAL_STORAGE_SIGNING_SECRET` (local test storage HMAC only), `RATE_LIMIT_HASH_SALT`, AI provider keys (`GEMINI_API_KEY` / `GOOGLE_GENERATIVE_AI_API_KEY`, `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`).
3. **`src/lib/env.ts` and `src/lib/supabase/server.ts`** mark `server-only` and throw if `SUPABASE_SERVICE_ROLE_KEY` is used without configuration. Admin client (`createAdminSupabaseClient()`) is never imported in a client component. Before deploying, run `grep -rn "SUPABASE_SERVICE_ROLE_KEY\|SERVICE_ROLE_KEY" .next/static` on your production build artifacts — it **must** return zero matches.
4. **Rotation on leak:**
   - Suspect `SUPABASE_SERVICE_ROLE_KEY` leak → rotate immediately in Supabase dashboard (`API settings` / `API keys`), update Vercel production env, redeploy, revoke old JWT keys, audit `audit_logs` and Postgres logs for mass reads or `user_roles` inserts around leak window.
   - Suspect `RAZORPAY_KEY_SECRET` or `RAZORPAY_WEBHOOK_SECRET` leak → rotate in Razorpay Dashboard (update webhook secret in the webhook config, not only env), redeploy Vercel, reconcile any orders created during the window (`payment_events` vs Razorpay dashboard).
   - Suspect AI API key leak → rotate in vendor console (Gemini/OpenAI/Anthropic); run up unpaid balance check and enable vendor hard spend limits.

---

## 2. Database, RLS and authorization model

- **14 migrations** in `supabase/migrations/` — apply in lexicographic order via `scripts/bootstrap-local-db.sh` locally or `supabase db push` / `psql` on hosted Supabase. **Never apply `supabase/tests/prelude-plain-pg.sql` on hosted Supabase** — hosted Supabase already owns `auth`, `storage` and the real `anon`, `authenticated`, `service_role` roles. Prelude is strictly for plain PostgreSQL test clusters, and `test-db.mjs` applies it only to brand-new isolated temp DBs where `auth.users` does not exist.
- **JWT role helper (`20261221000014_jwt_role_self_contained.sql`):** `public.jwt_role()` is `LANGUAGE sql STABLE` (SECURITY INVOKER), reads only `request.jwt.claim.role` and `request.jwt.claims ->> 'role'` GUCs (`SET search_path = public, pg_catalog`), and is granted only to `anon`, `authenticated`, `service_role` (`REVOKE` from `PUBLIC`). It intentionally has **zero reference to `auth.role()`** because Postgres's SQL inliner otherwise demands `USAGE ON SCHEMA auth` from caller roles (hosted Supabase restricts `USAGE` on `auth`). Do not "simplify" `jwt_role()` back to calling `auth.role()` — that reintroduces `42501 permission denied for schema auth` on protected writes like account deletion.
- **Protected profile fields:** trigger `protect_profile_fields` blocks non-service-role changes to `status`, `deletion_requested_at`, `scheduled_deletion_at`, `referred_by`, `guest_expires_at` (`42501 PROFILE_PROTECTED_FIELD`) so a signed-in user cannot mark themselves `active` after scheduling deletion, extend guest expiry or self-grant referral credit. Never disable this trigger.
- **Roles:** `/admin` checks `user_roles` admin membership AND `user.aal === 'aal2'` from `getAuthenticatorAssuranceLevel()` (Supabase SSR verifies session via `getUser()`; do not switch auth checks to `getSession()`). Clients cannot insert into `user_roles` (verified by RLS test 11). Keep it that way.
- **Money/credit RPCs:** 13 sensitive RPCs (credit reserve/refund, payment capture, duplicate-refund recording, admin metrics, etc.) are `EXECUTE` granted to `service_role` only (`test:rls` checks 22–23). Never `GRANT EXECUTE` on payment RPCs to `authenticated` to "fix" a client error — call them from server API routes using admin/service client.
- **Storage:** buckets (`resume-imports`, `exports`, `invoices`, etc.) are private with size limits and MIME allowlists (`test:exports` scenario 8). Owner-only read on own folder for imports/exports, no client upload/delete on storage objects directly (uploads go through inspected server API routes; exports go through `/api/export`; downloads use short-lived signed URLs — 10 minutes for exports — via `/api/storage/download` or `/api/export` response URLs).

---

## 3. Network, CSRF, CSP, headers and rate limits

- **`src/proxy.ts`** (Next proxy/middleware):
  - Generates a nonce per request and puts CSP headers on responses; script tags consume the nonce (D7 had to set `bypassCSP: true` on its *test-only* context solely to `addScriptTag` `axe-core` into the page; app code does not disable CSP).
  - Enforces CSRF Origin checks on all mutating `/api/` routes except `/api/webhooks/` (verified by HMAC signature `x-razorpay-signature`) and `/api/internal/jobs` (verified by `Authorization: Bearer <CRON_SECRET>` with constant-time compare via `verifyCronBearer`). Cross-site Origin mismatch is rejected (D4 tests cross-origin POST returning error). Keep `NEXT_PUBLIC_SITE_URL` accurate in production or legitimate same-origin requests behind custom domains can trip Origin checks (proxy also accepts Origin matching request `Host`).
  - Sets `Cache-Control: no-store` and `X-Robots-Tag: noindex` on private routes (verified in D4). Never relax `no-store` on `/api/` or `/app/` to make Lighthouse happy.
- **Next server config (`next.config.ts`):** `poweredByHeader: false`, `serverExternalPackages` includes `@react-pdf/renderer`, `mammoth`, `unpdf`, `razorpay`; Server Action body limit `6mb`; `outputFileTracingIncludes` bundles `./src/assets/fonts/**/*` so production PDF font embedding works on Vercel serverless. Keep those fonts in git.

### Rate-limit buckets (DB-backed `public.rate_limits` via `check_rate_limit` RPC)
| Bucket key | Limit / window | Where enforced |
|---|---|---|
| `public_ats_1day:<hash>` | **1** per 24h per IP hash | `/api/public/ats-check` (free public ATS tool; requires `consent: true` and 80–60,000 char resume text) |
| `public_cl_1day:<hash>` | **1** per 24h per IP hash | `/api/public/cover-letter` (guest/anon preview only; non-anon verified signed-in user gets full rule-based draft) |
| `guest-ip:<hash>` | **15** per hour per IP hash | `/api/session/guest` anonymous session creation (protects against bulk fake account creation) |
| `ai_ip_min:<hash>`, `ai_ip_day:<hash>` | **20/min**, **100/day** per IP | `src/lib/ai/gateway.ts` AI gateway calls |
| AI daily spend cap | Effective cap = min(DB `dailySpendCapPaise` from AI runtime settings, `AI_DAILY_SPEND_CAP_INR × 100` if > 0) paise/day (IST midnight reset). At cap, free-tier AI users (no tailoring/DOCX entitlement) get `429 FREE_AI_CAP_REACHED`; paid-feature users gated by credit balance. At alert ratio (default 70% of cap, `runtime.alertRatio`), maintenance job inserts deduped `ai_spend_cap_alert` in-app `notifications` to every `user_roles` admin and writes `audit_logs` `ai_daily_spend_70pct_alert` (in-app + audit log; does not enqueue a Resend email by itself). | `src/lib/ai/gateway.ts` (~434–446, key `ai_usage` sum of `cost_paise` today IST) and `src/lib/jobs/runner.ts` (~450–475, `aiSpendPaiseToday`) |

IP addresses are hashed with SHA-256 + salt (`RATE_LIMIT_HASH_SALT` in production) before storing in `rate_limits`. IPs are read from `X-Forwarded-For` (first value) then `X-Real-IP` (`src/lib/api.ts` `getClientIp`). E2E specs use unique test IPs per browser context via `context.setExtraHTTPHeaders({ 'x-forwarded-for': randomIp() })` **in tests only** so tests verify real limits without sharing localhost buckets.

---

## 4. Sensitive actions and re-authentication (`src/lib/reauth.ts`)

Account deletion (`DELETE /api/account`, body `{ confirmation: 'DELETE', password? }`), full data export (`/api/account/export`) and account-deletion undo (`POST /api/account` `{ action: 'cancel_deletion' }` — cancellation itself checks status `deletion_pending` and `scheduled_deletion_at` in future and writes `account_deletion_cancelled` audit log) are protected:
- `DELETE /api/account` requires `requireUser({ allowAnonymous: false })` + `requireRecentReauth`: either a password verified through a **fresh non-cookie-persisting Supabase client** (`signInWithPassword`, checking returned `user.id === currentUser.id`), or a session token passed to Supabase Auth (`sb.auth.getUser()`) that GoTrue verifies with its own signing keys, checking the verified user's `last_sign_in_at` is within **10 minutes**.
- Never read `auth_time`/`amr` from unverified `getSession()` cookie JWTs. This was fixed in this release (`src/lib/reauth.ts` now calls `getUser(token)` against Supabase Auth; unit tests in `tests/unit/reauth.test.ts` cover wrong password, forged/unverified token rejection, and 10-minute recency window).

---

## 5. Privacy & data lifecycle (exact intervals from `src/lib/jobs/runner.ts`)

| Data class | Retention / deletion rule | Verified |
|---|---|---|
| Guest local draft (not cloud-synced) | Stored only in that browser's `localStorage` (`Saved on this device` copy). Clearing browser data removes it. | D1 / M1 |
| Anonymous guest accounts | `guest_expires_at` = creation + **30 days**; job purges only users where GoTrue `is_anonymous` is still true (converted email accounts are never purged). Guests get 5 light credits and +10 once on email upgrade (15 lifetime max, never 20). | RLS test 24; job step 4 |
| Uploaded resume originals & transient extraction | Deleted from private storage after **24 hours** (`uploads.expires_at`), `extracted_text` and `draft_content` set to NULL, row marked `deleted` (`cleaned_at`). | Job step 1 |
| User resumes (active) | Kept until user deletes; version history stored in `resume_versions` owned by user. | Editor CRUD |
| Soft-deleted resumes (`deleted_at` set) | Recoverable within **7 days** (`/api/resumes/[id]/restore`); after 7 days job deletes rows and their export files. | Job step 2 |
| Generated PDF/DOCX export files (`resume_exports`) | Private bucket objects; rows have `expires_at` (**7 days**) — expired rows and storage files are deleted by maintenance job. | Job step 2b; `test:exports` 7 |
| Account deletion by user | Sets `profiles.status = 'deletion_pending'`, `scheduled_deletion_at = now + 7 days`, disables marketing emails, inserts in-app notification and `send_account_deletion_email` job, writes `account_deletion_scheduled` audit log. User can undo until `scheduled_deletion_at`. **No `auth.users` hard-delete during those 7 days** (D5, M2). | D5, M2 |
| Permanent account purge (after 7-day window or expired guest) | Deletes user upload/export storage files, cover-letter/support ticket free-text rows, invoice PDF files, scrubs `invoices.buyer_snapshot` to `{ name: 'Account erased' }` and sets `pdf_path = null`, calls GoTrue `admin.deleteUser(uid)` (DB FKs CASCADE profile/resumes/credits or SET NULL on financial rows keeping `amount`/`tax_amount` and scrubbed snapshot), writes audit log `account_permanently_deleted_after_7_day_window`. | Job step 5; `test:exports` scenario 9 |
| AI usage analytics rows (`ai_usage`) | Older than **180 days** pruned; `ai_credit_ledger` kept intact for financial/accounting audit. | Job step 3 |
| Consents (`consents`) | Purpose-wise records (`/api/consents`) for policy acceptance, AI processing and marketing; withdrawal updates marketing/AI preference without wiping billing ledger. | D4 / consent routes |
| Logs | Application code deliberately avoids logging resume body text; keep it that way when adding `console.error` or third-party loggers. Redact request bodies in any error-tracking integration you add later. | Code review — verify when wiring Sentry |

---

## 6. Personal Data Breach Runbook (PRD Section 28 requirement)

Triggers: accidental exposure of `SUPABASE_SERVICE_ROLE_KEY` or JWT signing secret; public bucket policy misconfiguration exposing exports/uploads; cross-user resume read (RLS regression); leaked AI provider prompt log containing resume PII; compromised Razorpay dashboard causing unknown refunds; ransomware/hosting account takeover.

1. **Triage & contain (target < 60 minutes from detection):**
   - Do **not** destroy evidence (save Cloud/Vercel/Supabase log exports to a restricted incident folder — never in public tickets).
   - For leaked secret → execute Section 1 rotation (service role key, webhook secret, AI keys, or Supabase JWT secret — note rotating Supabase JWT secret logs out active user sessions; communicate that clearly).
   - For RLS/storage policy regression → immediately set affected feature kill-switch where enforced (`ai_enabled` is enforced in `src/lib/ai/gateway.ts` via `isFeatureEnabled('ai_enabled', true)` and `payments_enabled` in `src/lib/billing/create-order.ts` — flipping those in Admin → Flags genuinely blocks AI gateway tasks and order creation respectively. For bugs on routes not covered by those two flags, block via Vercel Deployment Protection or a hotfix deploy).
2. **Scope & impact assessment (hours 2–24):**
   - Identify exact rows/columns exposed (e.g., `resumes.content` contains name, phone, email, address, employers, education; `invoices.buyer_snapshot` has billing identity — already scrubbed if account purged).
   - Use `audit_logs` (append-only; query via service role directly in SQL console: `SELECT created_at, action, actor_id, target_id, metadata FROM public.audit_logs WHERE created_at > :window_start ORDER BY created_at`), Supabase Postgres API logs, and `orders`/`payments` reconciliation.
   - Keep a written timeline with UTC/IST timestamps and exact affected user_id set (count distinct, never guess). **Never write user names, phones, or resume lines into the incident report.**
3. **Notify (legal/DPDP Act alignment — have legal counsel confirm timelines & thresholds):**
   - India DPDP Act 2023 requires notifying the Data Protection Board of India and each affected Data Principal of a personal data breach (confirm current Rules' exact timing requirements with counsel before launch). Be transparent: what happened, categories of personal data affected, consequences, mitigation already taken, what the user should do (no password reuse, watch phishing pretending to be QueensGuard refund desk), and how to contact grievance.
   - Use in-app `notifications` table (`admin` or support workflow) and Resend (once `RESEND_API_KEY` and SPF/DKIM/DMARC are working) — never mass-email from personal Gmail accounts.
4. **Eradicate & recover:**
   - Apply hotfix through code review and passing `npm run test:rls` (add a regression test for the exact leak vector — never weaken RLS or grant broad `auth` USAGE).
   - Restore any deleted records only from clean pre-incident backup after confirming restore integrity.
5. **Post-incident (within 5 working days):**
   - Blameless postmortem: root cause, detection gap, fix commit SHA, new automated regression test added, remaining risk accepted by founder.

---

## 7. User rights, grievance & support handling (DPDP / PRD)

- **Access / portability:** user can download all own data via `/api/account/export` (recent-auth protected) or profile settings.
- **Correction:** user edits own profile/resume in editor (`protect_profile_fields` allows normal fields like display name — RLS test 18).
- **Erasure:** user schedules deletion from `/app/settings` (or public `/delete-account` guidance page); 7-day undo window, then hard purge as described in Section 5. Users can also request immediate account removal by contacting support/grievance — operator must still respect `scheduled_deletion_at` logic or run an explicit audited admin action after verifying identity (never delete `auth.users` by email string alone without checking `user_id` and confirming it isn't someone else).
- **Grievance officer contact:** read from `app_settings` (`grievanceEmail`, default `grievance@queensguard.tech`, and support `support@queensguard.tech`, default `support@queensguard.tech` — editable in Admin → Settings). Ensure these mailboxes actually exist and receive mail (with SPF/DKIM/DMARC on the domain) before launch. Respond to access/correction/erasure requests within the timeline your published Privacy Policy promises.
