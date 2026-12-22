# Deployment & Local Operations Runbook

---

## 1. Local stack in this workspace (running services — how they fit together)

This sandbox runs an offline Supabase-compatible stack from local binaries (no hosted Supabase connection is required, and unrelated connected Supabase projects named `Mind Hunt`, `pharmacy management system`, `Himalaya Pharmacy` must **never** be modified):

| Component | Address | Data / config | Purpose |
|---|---|---|---|
| PostgreSQL 17.12 | `127.0.0.1:55432` (data dir `/tmp/qg-pgdata`) | `postgres` superuser local-only password; **never drop or wipe `/tmp/qg-pgdata` or DB `postgres`** | App DB with 14 migrations + `seed.sql` and real GoTrue `auth` tables |
| PostgREST | `127.0.0.1:3333` (`/tmp/qg-postgrest.conf`) | JWT secret local test secret (`super-secret-jwt-token-with-at-least-32-characters-long`) | REST API under PostgREST roles `anon` / `authenticated` / `service_role` |
| GoTrue (Supabase Auth) | `127.0.0.1:9999` (`/tmp/qg-bin/auth`) | Env in `scripts/start-local-preview.sh` (`GOTRUE_EXTERNAL_ANONYMOUS_USERS_ENABLED=true`, `GOTRUE_MAILER_AUTOCONFIRM=true`, TOTP enabled) | Real JWT sessions, email/password login, anonymous guests, TOTP MFA AAL2 |
| Local Supabase gateway | `127.0.0.1:54321` (`scripts/local-supabase-gateway.mjs`) | Proxies `/auth/v1/*` → `:9999` and `/rest/v1/*` → `:3333` | Same-origin/simulated Supabase URL for `@supabase/ssr` and PostgREST |
| Next.js production preview | `0.0.0.0:3000` | Managed via `start_process` (`scripts/start-local-preview.sh`) | Production build preview (`next start`) |

Important `/tmp` facts:
- `/tmp` is RAM-backed tmpfs (~992 MB cap). Large archives in `/tmp` can OOM/disk-full the sandbox — clean up `.tar.xz` archives after unpacking, and never touch `/tmp/qg-root`, `/tmp/qg-bin` binaries, or `/tmp/qg-pgdata`.
- Host RAM is ~1982 MB with **0 swap**. Running a cold `next build` alongside other memory-heavy processes OOMs with SIGABRT. Build on such a host ONLY via:
  ```bash
  # Either through the script (recommended — applies migrations idempotently, then warms tsc, then builds, then starts):
  bash scripts/start-local-preview.sh --build
  # Or manually:
  ./node_modules/.bin/tsc --project tsconfig.json --noEmit --declarationMap false --emitDeclarationOnly false --tsBuildInfoFile .next/cache/.tsbuildinfo
  NODE_OPTIONS="--max-old-space-size=800" npm run build
  ```
  Never run concurrent bash jobs while `next build` is running, and never pass `tsc --incremental false` on cold typecheck (needs >700 MB RSS). `typescript.ignoreBuildErrors` must remain false/unset (it is not enabled in `next.config.ts`).
- **Plain `tsc --noEmit` writes root `tsconfig.tsbuildinfo`** because `tsconfig.json` has `incremental: true` — Next 16's `useTypeScriptCli` build looks for `.next/cache/.tsbuildinfo`, so pre-warming that exact path (`start-local-preview.sh` does this automatically on `<3072MB` hosts) is what lets the build reuse the warm cache cleanly.

`scripts/start-local-preview.sh` modes:
- `bash scripts/start-local-preview.sh` (or `npm run stack:local`): reuses already-listening Postgres/PostgREST/GoTrue/gateway, applies `scripts/bootstrap-local-db.sh` (idempotent), builds only if `.next/BUILD_ID` is missing, and `exec`s Next on `0.0.0.0:${PORT:-3000}`.
- `bash scripts/start-local-preview.sh --build`: same, but forces rebuild (using warm `tsc` pre-step on <3 GB RAM hosts).
- `bash scripts/start-local-preview.sh --skip-build`: assumes `.next` already built and starts `next start`.
- Always binds `0.0.0.0` (`next start -H 0.0.0.0` or `start -p ... -H 0.0.0.0` — check `start-local-preview.sh` line using `0.0.0.0` when changing ports) so remote sandbox preview URLs (`https://<port>-<sandbox>.e2b.app`) work.

### Environment values used locally for tests
Local `.env.local` (gitignored) sets `APP_RUNTIME_ENV=test`, `SUPABASE_STORAGE_MODE=local-private` with `LOCAL_STORAGE_SIGNING_SECRET`, `NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321`, `LOCAL_SUPABASE_GATEWAY_URL=http://127.0.0.1:54321`, `NEXT_PUBLIC_SUPABASE_PROXY=true` (rewrites browser Supabase calls through same-origin `/supabase/*` → `LOCAL_SUPABASE_GATEWAY_URL`, avoiding browser CORS issues), `GOOGLE_OAUTH_ENABLED=false`, `AI_PROVIDER=gemini` without external keys (exercises local helper fallback, clearly labelled), and Razorpay simulator mode without live keys.

---

## 2. Isolated SQL testing on local or CI PostgreSQL

`scripts/lib/test-db.mjs` is used by `npm run test:rls` and `npm run test:exports`:
- Connects to the maintenance cluster chosen from `TEST_DATABASE_URL` → `SUPABASE_DB_URL` → `DATABASE_URL` (falls back to individual `PG*` vars via `scripts/lib/load-env.mjs`).
- Creates a **brand-new** database (`qg_rls_test_<random>` or `qg_exp_test_<random>`), connects to it as superuser, and runs `supabase/tests/prelude-plain-pg.sql` **only** when `auth.users` does not exist (it creates `anon`, `authenticated`, `service_role` roles if missing, `auth.users`, `auth.uid()`, `auth.role()`, `storage.buckets`, `storage.objects`, `storage.foldername()`, `extensions` schema and `GRANT USAGE ON SCHEMA auth, storage`).
- Applies all migrations from `supabase/migrations/` inside individual `BEGIN`/`COMMIT` blocks (rolls back cleanly on error), then `supabase/seed.sql`.
- Runs assertions using `SET LOCAL ROLE anon` / `SET LOCAL ROLE authenticated` with JWT GUCs (`request.jwt.claim.sub`, `role`, `aal`, `request.jwt.claims`) so RLS is genuinely evaluated (not bypassed as superuser — note `service_role` intentionally has `BYPASSRLS` and tests exercise non-superuser roles via `roleClient` / `SET LOCAL ROLE`).
- In `finally` drops **only** that temporary database (`DROP DATABASE IF EXISTS ... WITH (FORCE)`). It never touches `postgres` or your development data.

On GitHub Actions CI (`.github/workflows/ci.yml`), the `services.postgres` container (`postgres:17` official image, user/password `postgres`, port `5432`) provides superuser `postgres` and `pgcrypto` contrib module (migration 1 runs `CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;` — `prelude-plain-pg.sql` creates `extensions` schema first). That is why `ci.yml` sets `TEST_DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:5432/postgres` and needs no hosted Supabase for SQL tests. For `next build` on CI, `APP_RUNTIME_ENV=test` and dummy non-empty Supabase key strings are provided and `NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321` is unreachable during build — `getPlansFromDb`/`getTemplatesFromDb` catch fetch errors and pages handle empty/fallback plan lists at runtime (public pages are dynamic `ƒ`). Keep those placeholders out of any deployed environment.

---

## 3. Production deployment on hosted Supabase + Vercel (step-by-step)

### A. Create dedicated production Supabase project
1. Create a NEW Supabase project (do not touch unrelated org projects). Mumbai region **`ap-south-1`** is the closest low-latency region for India (verify region availability and PITR pricing on Supabase pricing page).
2. In **Authentication → URL Configuration**:
   - Site URL: `https://resume.queensguard.tech`
   - Redirect URLs: `https://resume.queensguard.tech/auth/callback` (and `https://resume.queensguard.tech/**` only if needed; tighter exact paths are safer).
3. Email confirmation: **disable** local-style autoconfirm for production. Configure custom SMTP or your domain's transactional provider for Supabase Auth emails, or set up Resend SMTP credentials — local GoTrue `GOTRUE_MAILER_AUTOCONFIRM=true` is for tests only.
4. Google OAuth (optional at launch — leave `GOOGLE_OAUTH_ENABLED=false` until verified): configure Google Cloud OAuth client ID/secret in Supabase Auth → Providers → Google and callback `https://<project-ref>.supabase.co/auth/v1/callback`; publish consent screen; then set `GOOGLE_OAUTH_ENABLED=true`.

### B. Apply database migrations and seed (idempotent)
Run the 14 files in `supabase/migrations/` in order using either Supabase CLI or `psql`:
```bash
export SUPABASE_DB_URL='postgresql://postgres:<password>@db.<project-ref>.supabase.co:5432/postgres'
for f in supabase/migrations/*.sql; do
  psql "$SUPABASE_DB_URL" -v ON_ERROR_STOP=1 -1 -f "$f"
done
psql "$SUPABASE_DB_URL" -v ON_ERROR_STOP=1 -f supabase/seed.sql
```
- Each migration should run once on a fresh project (or use `supabase db push` with Supabase CLI linked to your project ref so `supabase_migrations.schema_migrations` tracks applied versions).
- `scripts/bootstrap-local-db.sh` can also apply to a chosen DB via env, skipping already-recorded 14-digit versions and recording them in `supabase_migrations.schema_migrations`. It never drops DBs and applies `seed.sql` (`ON CONFLICT DO NOTHING`).
- **NEVER** run `supabase/tests/prelude-plain-pg.sql` on hosted Supabase.
- After running seed, immediately check in Admin Settings / DB:
  - 6 templates active (3 Free `ats-classic`, `minimalist`, `fresher`; 3 Pro `modern`, `software-engineer`, `experienced-professional`), 9 inactive.
  - Active plans: `free` ₹0, `premium_download` ₹14900 paise, `pro_monthly` ₹29900, `pro_annual` ₹149900. `resume_unlock_99` and `job_ready_199` `active=false`.
  - `app_settings` GST-unregistered unless and until your CA confirms GST registration (`gstin` setting, taxable turnover threshold).
  - `app_settings` feature flags match intent (`payments_enabled`, `ai_enabled`, `subscriptions_autopay_enabled` — note `subscriptions_autopay_enabled` seeded `true` while `razorpay_plan_id` is NULL → still `fixed_term` passes).
  - `supportEmail` and `grievanceEmail` in `app_settings` set to real monitored mailboxes (defaults `support@queensguard.tech` and `grievance@queensguard.tech`).
  - Promote ONLY the founder/admin accounts by inserting into `public.user_roles` via `service_role`/SQL (never let clients self-insert — RLS blocks it). Enrol TOTP MFA on `/admin/mfa` for every admin.

### C. Configure Razorpay for production (without live keys — keep fixed-term simulator OFF)
- Understand simulator activation: code enables local payment simulator when running in non-production runtime mode / without Razorpay keys (`APP_RUNTIME_ENV=test` or local mode). **On Vercel production set `APP_RUNTIME_ENV=production` (or `production` value not equal to `test`) AND set `RAZORPAY_KEY_ID` + `RAZORPAY_KEY_SECRET` so live Razorpay order creation runs** — verify in code `src/lib/billing/` `isTestSimulatorAllowed()` rule before going live: simulator is hard-disabled whenever `isRazorpayLiveConfigured()` (`RAZORPAY_KEY_ID` + `RAZORPAY_KEY_SECRET` set — including `rzp_test_` keys), and even with keys absent requires `APP_RUNTIME_ENV === 'test'` or `NODE_ENV !== 'production'`. So with `APP_RUNTIME_ENV=production` and real Razorpay keys set on Vercel, the simulator is doubly disabled and its endpoints reject use; `/api/checkout/verify` without keys returns `503 PAYMENT_PROVIDER_NOT_CONFIGURED`.
- Add `https://resume.queensguard.tech/api/webhooks/razorpay` in Razorpay Dashboard → Account & Settings → Webhooks for `payment.captured` and `payment.failed` (and refund/subscription events if AutoPay enabled). Save that webhook's specific secret as `RAZORPAY_WEBHOOK_SECRET` (not `RAZORPAY_KEY_SECRET`).
- Keep subscription plans on `fixed_term` (`razorpay_plan_id = NULL`) unless you deliberately want Razorpay AutoPay mandates — fixed-term passes never auto-renew, have clear expiry dates, and are labelled accordingly.

### D. Configure Resend + SPF / DKIM / DMARC
1. Add sending domain in Resend (e.g. `mail.queensguard.tech`), add all DNS records Resend gives you (SPF TXT, 3 DKIM CNAME/TXT records, DMARC TXT `_dmarc` starting `v=DMARC1; p=none;` then move to `p=quarantine`/`p=reject` after verifying alignment).
2. Set `RESEND_API_KEY` (server only) and `EMAIL_FROM="QueensGuard.tech <notifications@mail.queensguard.tech>"` (must match verified domain).
3. Trigger a test job in Admin Jobs panel (or schedule test deletion-notice preview on a test account) and confirm `jobs.status = 'succeeded'` (not `cancelled`/`EMAIL_PROVIDER_NOT_CONFIGURED`) and message arrives in an inbox.

### E. Configure AI vendors and Turnstile
- Choose `AI_PROVIDER` (`gemini` default, or `openai` / `anthropic`) and set ONLY the matching `*_API_KEY` (plus paid-tier vendor project/billing limits).
- If default model IDs (`gateway.ts`: `gemini-3.1-flash-lite` / `gemini-3.8-flash`, `gpt-4o-mini` / `gpt-4o`, `claude-3-5-haiku-latest` / `claude-sonnet-4-5`) differ from current vendor catalog IDs, set `AI_MODEL_GEMINI_LIGHT`, `AI_MODEL_GEMINI_DEEP`, `AI_MODEL_OPENAI_LIGHT`, `AI_MODEL_OPENAI_DEEP`, `AI_MODEL_ANTHROPIC_LIGHT`, `AI_MODEL_ANTHROPIC_DEEP` (`src/lib/env.ts` maps these via `aiModelOverrides` to gateway models).
- Set `AI_REQUEST_TIMEOUT_MS` (default `25000`, clamped `3000`–`120000` ms; keep function `maxDuration` on Vercel compatible), `USD_INR_RATE` (metering estimate, default 84), and understand the AI spend cap behavior: `AI_DAILY_SPEND_CAP_INR` (env, INR) is converted to paise and `min()`-combined with DB `dailySpendCapPaise` in `gateway.ts` — hitting 100% of today's IST `ai_usage.cost_paise` throws `429 FREE_AI_CAP_REACHED` for free-tier users (paid tailoring/DOCX users spend credits from their ledger), and maintenance jobs post a 70% `ai_spend_cap_alert` notification. Set both vendor-side hard budget limits in the Gemini/OpenAI/Anthropic consoles as an outer cap so paid-user credit usage cannot exceed your wallet.
- Set `NEXT_PUBLIC_TURNSTILE_SITE_KEY` and `TURNSTILE_SECRET_KEY` in production and verify guest endpoints enforce Turnstile when configured (rate limits + DB caps still apply as defense-in-depth).

### F. Vercel project settings
- Framework: Next.js (preset auto-detected). Region: `bom1` (`vercel.json` has `"regions": ["bom1"]` and cron `{ "path": "/api/internal/jobs", "schedule": "*/15 * * * *" }`).
- Node version: **22.x** (`engines.node` is `>=22.12.0`, and Node 22 supports `Map.groupBy` used by Vitest 5 reporters).
- Env vars to set in Vercel Production:
  - `NEXT_PUBLIC_SITE_URL=https://resume.queensguard.tech`
  - `APP_RUNTIME_ENV=production`
  - `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`
  - `SUPABASE_STORAGE_MODE=supabase` (**do not** set `local-private` on Vercel — local filesystem on serverless is ephemeral/shared-insecure and is rejected on Vercel by design; local signing secret is irrelevant when `supabase` storage driver is active)
  - `RATE_LIMIT_HASH_SALT` (long random hex, e.g. `openssl rand -hex 32`)
  - `CRON_SECRET` (≥32 random chars — Vercel Cron automatically attaches `Authorization: Bearer $CRON_SECRET` on cron requests; `/api/internal/jobs` accepts both GET and POST for cron jobs)
  - `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET` (live or `rzp_test_` sandbox for a staging environment)
  - AI keys (`GEMINI_API_KEY` etc.) once you are ready to enable external AI (`ai_enabled` flag enforced in `gateway.ts` + `dailySpendCapPaise` DB setting and vendor console budgets — also set `AI_DAILY_SPEND_CAP_INR` for a tighter `min()` env cap on free AI); Resend `RESEND_API_KEY` & `EMAIL_FROM`; Turnstile keys.
- **Storage check before launch:** Vercel serverless cannot use local private storage — keep `SUPABASE_STORAGE_MODE=supabase` and verify private buckets exist in Supabase Storage (created by migrations 6 / storage SQL) with proper private `public=false` flags (`test:exports` scenario 8 checks bucket flags & limits).

---

## 4. Post-deploy smoke sequence (15 minutes)

1. `curl -I https://resume.queensguard.tech/` → HTTP 200, security headers present; `/robots.txt` and `/sitemap.xml` return 200 with production domain URLs (`NEXT_PUBLIC_SITE_URL`).
2. Open `/pricing` in incognito on phone and desktop → prices are ₹0, ₹149, ₹299, ₹1,499; subscription cards explicitly state non-renewing fixed-term (or approved AutoPay) terms next to the button.
3. Guest flow on `/app/new`: type a name, refresh page (draft persists), click **Save to cloud**, confirm you land on `/app/resumes/<uuid>/edit` and browser is now authenticated as anonymous guest.
4. Upgrade guest to a test email account → confirm same user id and 15 total light credits (`5 + 10` once) in Settings/Billing and `GET /api/account/status`.
5. Export free PDF on `ats-classic` (tick `Accuracy confirmation:`) → PDF downloads, opens, text is selectable (`Ctrl+A` selects text). Confirm DOCX and Pro template PDF prompt appropriate unlock on Free.
6. Buy a ₹149 plan on **Razorpay live/test keys intentionally enabled for test** (or sandbox) → confirm Razorpay Dashboard shows real payment ID, DB `payments` row matches, invoice generated, entitlement unlocked for that 1 `resume_id`.
7. Admin on a non-admin account → denied. Admin with AAL1 → held at MFA prompt. Enrol TOTP via authenticator app → AAL2 unlocks `/admin` and a flag toggle writes an `audit_logs` row.
8. Run `npm run test:rls` against CI Postgres (not against production with destructive tests? **`test:rls` creates its own isolated temp databases** — still run `test:rls` against a scratch CI/local cluster, never point `TEST_DATABASE_URL` at production because `CREATE DATABASE`/`DROP DATABASE` maintenance requires cluster superuser).

---

## 5. Backups, rollback and maintenance

- **Backups:** Enable daily logical backups or PITR on Supabase Pro. Keep one weekly encrypted off-platform `pg_dump` backup (include `auth` schema users or rely on Supabase Auth-managed backups — logical dumps must handle GoTrue password hashes securely, store encrypted with restricted IAM/bucket access). Perform one documented restore drill into a scratch database before launch (`docs/PRODUCTION_LAUNCH_CHECKLIST.md` item 7).
- **Code rollback on Vercel:** use Vercel Dashboard → Deployments → Instant Rollback to previous working production deployment (env vars changes are not always reverted by rollback — check Production env scope).
- **Database rollback:** migrations here are additive — do NOT write down-migrations that drop `payments`/`invoices`/`audit_logs` on production. Fix forward with a new timestamped migration (`YYYYMMDDHHMMSS_description.sql`). If a migration fails mid-transaction, it rolls back; inspect `supabase_migrations.schema_migrations` so you never half-apply one.
