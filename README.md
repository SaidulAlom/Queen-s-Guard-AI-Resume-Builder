# QueensGuard Resume AI

Truth-first, ATS-readable resume and cover-letter builder for Indian job seekers (fresher to mid-career), built with **Next.js 16 App Router (strict TypeScript)**, **Tailwind CSS 4**, **Supabase (Auth / Postgres RLS / Storage)**, **`@react-pdf/renderer` + `docx`**, a deterministic explainable ATS engine, and **Razorpay** order / fixed-term pass billing in rupees.

- Product domain target: `resume.queensguard.tech` (operator: QueensGuard.tech)
- Specification & implementation contract: `PRD.md` and `IMPLEMENTATION_PLAN.md`
- Honest status checklist: `TASKS.md` · Launch checklist: `docs/PRODUCTION_LAUNCH_CHECKLIST.md`
- Runbooks: `docs/DEPLOYMENT_RUNBOOK.md`, `docs/SECURITY_PRIVACY_RUNBOOK.md`, `docs/TESTING.md`

---

## 1. What is genuinely built and locally verified

- **Truth before polish:** Zod-validated resume schema, fact-ledger-friendly sections (personal, summary, education, experience, projects, skills, certifications, internships, achievements, volunteering, languages, hobbies/portfolio links — ordered and hideable), section DnD (`@dnd-kit`) plus keyboard up/down controls, form editor and guided-question interview mode (fresher-friendly: projects beside education, never inventing employers or dates). A deterministic **fact validator** checks generated/suggested text against source facts (no invented companies, numbers, degrees or dates).
- **Guest-first mobile flow:** Build on device (`localStorage`, survives page reload), view a live DOM preview at 360px, then click **Save to cloud** to create an anonymous Supabase Auth session and sync without losing work. Email/password or Google (when enabled) account conversion keeps the **same user UUID** and resumes. Guests get **5 light AI credits** and **+10 once** on verified email conversion (15 lifetime free total — never 20; verified in RLS test 24 and D1).
- **Editor:** autosave (server-synced when cloud-saved, `version` optimistic concurrency), version history + restore modal, 100-step undo/redo, paper size A4 / Letter, ATS readiness panel with explainable arithmetic, JD tailoring suggestions with explicit confirm-before-apply (`Confirm & put in my resume`), cover-letter studio, 5 MB / 10-page PDF/DOCX import with magic-byte inspection and **24-hour** original retention.
- **Templates:** 15 designs supported by our renderer metadata, **6 active for MVP** in `resume_templates` (inactive 9 remain catalogued and shown as "post-MVP / inactive" in `/templates`, rejected by `POST /api/resumes` with `TEMPLATE_UNAVAILABLE` and hidden to `anon` by RLS):
  - Free (`tier='free'`, `active=true`): `ats-classic`, `minimalist`, `fresher`
  - Pro (`tier='pro'`, `active=true`): `modern`, `software-engineer`, `experienced-professional`
- **Real file exports (`@react-pdf/renderer` and `docx`):** selectable-text PDFs (never raster screenshots) and editable `.docx` with real headings/bullets, logical reading order, A4 or US Letter. Placeholder markers (like `[add number]`) block export with `422 PLACEHOLDERS_REMAIN`. Every download requires explicit accuracy attestation (`Accuracy confirmation:`). Pro-locked template PDF on Free has an explicit **"Use free basic PDF instead"** fallback; DOCX on Free is gated on the server (`402`).
- **Deterministic ATS scoring:** pure local function — 20 parseability, 15 completeness, 30 JD keyword match (required terms weighted 2×), 10 skills evidence, 15 achievement quality, 10 grammar/consistency → 70 points without JD and normalised to 100 (`score × 100/70`). Explainable fixes, required disclaimer, and `aiUsed: false`. AI suggestions (when configured) are a separate optional layer and never change deterministic arithmetic. Public ATS tool: 1 check/day/IP (`429 DAILY_LIMIT_REACHED` on 2nd), 80–60,000 chars, explicit consent, top 3 fixes.
- **Cover letters:** editor/studio + PDF/DOCX export under entitlement rules. Public cover-letter generator returns a rule-based fact-locked draft (`aiUsed: false`, 1/day/IP): guests see `previewText` (`Rule-based · 0 credits`, remaining part locked with clear sign-in prompt); signed-in non-anonymous verified users get full text (`fullText`). Guests never receive hidden `fullText` from the API.
- **Admin, jobs & email automation:** `/admin` gated on `admin` role (`user_roles`) **AND** `aal2` MFA (real GoTrue TOTP enrolment/verification on `/admin/mfa`). Non-admins get HTTP 403-style denial; AAL1 admins are held at the MFA gate. Admin panels read DB counts (`admin_overview` RPC excludes fixed-term passes from MRR, excludes `is_test` money from revenue and guests from payer conversion denominator). Durable `jobs` queue (`/api/internal/jobs` behind `Authorization: Bearer <CRON_SECRET>`, supports both `POST` and Vercel Cron `GET`, `vercel.json` schedules `*/15 * * * *` in `bom1`) handles transactional email jobs, retries with leases/dedupe, retention cleanup and subscription/pass maintenance. With `RESEND_API_KEY` unset, email jobs end honestly as `cancelled` with `EMAIL_PROVIDER_NOT_CONFIGURED` (never fake "sent").

---

## 2. Plans, prices and entitlements (from database `plans`, paise)

Prices shown in UI and checkout come from DB `plans` (verified by RLS test 1 and E2E). Checkout never trusts a browser price.

| Code | Name | Price | Type | Entitlements (from `plans.entitlements` & migrations) |
|---|---|---|---|---|
| `free` | Free | **₹0** (`0`) | Free | 1 active cloud resume; 5 guest light credits (+10 once on email conversion = 15 total); free ATS analysis; PDF export on Free templates (Pro template PDF requires basic-layout fallback or Pro unlock); no DOCX; `coverLetterExport: false` |
| `premium_download` | Premium Resume Download | **₹149** (`14900`) | One-time | **Lifetime** PDF, DOCX and all-template access on **ONE chosen `resume_id`** (`scope: 'resume'`, `lifetime: true` grants); **30 days** account-level Tailoring and Cover Letter access; **20 light + 2 deep credits once** (`creditReset: 'none'`). The `duration_days = 30` column on the plan row refers to the 30-day extras — file/template unlocks on that 1 resume are lifetime. |
| `pro_monthly` | Pro Monthly | **₹299** (`29900`) | Subscription pass (`fixed_term` while `razorpay_plan_id` is NULL) | 30-day account pass (`duration_days: 30`), **never auto-renews**; up to **25** active resumes, Pro PDF + DOCX on Pro templates, tailoring + cover letter exports during pass validity; **300 light + 20 deep** credits (`creditReset: 'monthly'` target — initial grant + monthly refresh for longer passes). Cancel API preserves `current_period_end` (`cancelled_keeps_access_until_period_end`). |
| `pro_annual` | Pro Annual | **₹1,499** (`149900`) | Subscription pass (`fixed_term` while `razorpay_plan_id` is NULL) | **365-day** non-renewing pass (`duration_days: 365`), **never auto-renews**; 25 resumes, Pro PDF + DOCX, tailoring + CL during validity; **300 light + 20 deep** credits initial + monthly credit refresh target (idempotent — tested in `test:exports` scenario 5). |

Seeded but **inactive** (`active = false`): `resume_unlock_99` (₹99, `9900` paise) and `job_ready_199` (₹199, `19900` paise). Checkout refuses them with `422 PLAN_UNAVAILABLE`. Turning them on is an explicit admin/product decision, never a hidden checkout trick.

**Fixed-term vs AutoPay:** Because seeded subscription rows have `razorpay_plan_id IS NULL`, server checkout automatically uses **`fixed_term` non-renewing passes** (no recurring mandate created, labelled `Fixed-term (never renews)` in Billing). AutoPay mandates are only used when `plans.razorpay_plan_id` is configured on a live Razorpay account. AutoPay MRR is excluded from fixed-term revenue in `/admin` metrics.

**Refund policy (encoded in pure `payment-policy.ts` + DB RPCs + API):**
- Duplicate charge (e.g. retry created two payments for same order / capture replay): auto-approved refund path for the duplicate payment while **keeping original payment/order/unlock intact** (verified end-to-end in D2 and `test:exports` scenario 4).
- Technical failure (7 days window rule per policy): enters admin manual review (`technical_failure` → 201 review case, audit `refund_requested_manual_review` — D3), never silently auto-refunded or silently denied.
- 7-day undownloaded (`nothing_downloaded` / `other` within 7 days and no download stamped): auto-approved (`SEVEN_DAY_UNDOWNLOADED`). Once a non-basic/paid file is downloaded, full-refund auto-approval is refused (`DOWNLOADED_OUTSIDE_AUTO_RULE` — verified in D2). Full refund on a non-duplicate order revokes that order's entitlements. All reasons must be 10–900 characters.
- Invoices follow sequential Indian financial-year numbering; GST is toggled off while `app_settings` marks GST unregistered (`₹0` GST tax invoice rows verified in `test:exports`).

---

## 3. AI, payments, OAuth and email runtime modes — read this before deploying

This codebase does **not** fabricate live vendor success. Understand exactly how each boundary behaves:

### AI (`src/lib/ai/gateway.ts`)
- Supported providers: `gemini` (default), `openai`, `anthropic` via `AI_PROVIDER` + respective API keys (`app_settings.ai_models` sets DB model map; env `AI_MODEL_GEMINI_LIGHT` / `AI_MODEL_GEMINI_DEEP` etc. override DB models). Includes prompt registry + versions (`promptVersion` recorded), structured Zod schemas, PII minimisation (`minimizePersonalData`), prompt-injection delimiters (`wrapUntrustedData`) and `detectInjectionSignals` warnings on job descriptions, **fact validator**, credit reservation via SQL RPC (`reserve_ai_credits` BEFORE model call — insufficient credits throw `402 INSUFFICIENT_CREDITS`), timeouts with bounded retry/backoff, and AI daily spend cap logic (`gateway.ts` ~434–446): effective cap in paise is the lower of DB `dailySpendCapPaise` and `AI_DAILY_SPEND_CAP_INR × 100` (when env > 0), measured against today's `ai_usage.cost_paise` from midnight IST — at 100% it blocks **free-tier AI users** (no tailoring/DOCX entitlement) with `429 FREE_AI_CAP_REACHED`, while paid-feature users rely on their credit balance. Separately, maintenance jobs compute `aiSpendPaiseToday` and at the alert ratio (default 70% of cap) insert in-app `notifications` rows (`type: 'ai_spend_cap_alert'`, `href: '/admin'`) to **every user with `admin` role in `user_roles`** plus an `audit_logs` row (`action: 'ai_daily_spend_70pct_alert'`), once per IST calendar day (`src/lib/jobs/runner.ts` ~450–485). That alert is in-app + audit-log (it does not itself queue a Resend email job — check `/admin` notifications or wire external uptime/alerting). `USD_INR_RATE` (default 84) is used only to convert model USD cost estimates to paise.
- **Local fallback behaviour (when no provider API key is set for the chosen provider, `isLive = Boolean(apiKey)`):** `/api/ai/[task]` still runs its normal auth, consent/feature/rate-limit and credit-reservation pipeline, then executes a **local server helper** without sending resume text to any external AI service. Response fields explicitly disclose it: `mode: 'local_deterministic'`, `provider` = selected default name, and `providerLabel` = `<Provider> (not connected — local helper used)` (cover letters use `local server helper used; no text sent to external AI`), and `ai_usage` rows are logged with `provider: 'local-template'`, `model: 'deterministic-local-helper'`. Local tasks: `extract_import` maps existing draft fields for review (`nothing is saved to your resume until you confirm`); `cover_letter` builds a fact-locked letter from user facts (`buildFactLockedCoverLetter` + `validateLetterDraft` — if fact validation fails, returns **empty `suggestions`** and honest guidance to write it in own words rather than inventing); other tasks use `localGenerateForTask` over user's own content. Credit cost follows normal task cost (`creditsUsed: costAmount`); results are cached 10 min in memory per request key. Public rule-based ATS and public cover-letter tools are separate endpoints that cost 0 credits and report `aiUsed: false`. **This differs from `IMPLEMENTATION_PLAN.md` §3's aspirational wording about an unconditional `AI_NOT_CONFIGURED` 503 for AI tasks** — only `email` (`EMAIL_NOT_CONFIGURED` → job `cancelled`) and non-simulator payment verification (`PAYMENT_PROVIDER_NOT_CONFIGURED` 503 from `/api/checkout/verify`) hard-fail on missing vendor keys by design. External Gemini/OpenAI/Anthropic calls are **unverified locally** (no API keys present).

### Payments (`src/lib/billing/*`, Razorpay)
- With `RAZORPAY_KEY_ID`/`RAZORPAY_KEY_SECRET` unset in `APP_RUNTIME_ENV=test` / local, checkout offers a clearly labelled in-browser modal: **`LOCAL TEST SIMULATOR — NO REAL MONEY`**. Completion via `/api/checkout/simulator-complete` creates `order_SIM_*` / `pay_SIM_*` rows with `is_test = true` and runs the **same** server-side idempotent `apply_payment_capture` RPC and entitlement grants as a verified webhook.
- Webhook endpoint `POST /api/webhooks/razorpay` is CSRF-exempt (signed instead), requires valid `x-razorpay-signature` HMAC-SHA256 over the **raw request body** using `RAZORPAY_WEBHOOK_SECRET` (locally derived deterministically from `LOCAL_STORAGE_SIGNING_SECRET` via simulator helper) and enforces `isTestSimulatorAllowed()` (`src/lib/billing/checkout.ts`: **false whenever `isRazorpayLiveConfigured()` is true**, otherwise requires `APP_RUNTIME_ENV === 'test'` or `NODE_ENV !== 'production'`). When `RAZORPAY_WEBHOOK_SECRET` IS set, only that secret verifies live webhooks (`source: 'razorpay'`); when it is not set and simulator is allowed, a derived local-only secret (`source: 'local_simulator'`) is used and **rejects any webhook missing `test_simulator: true` (`403 SIMULATOR_FLAG_REQUIRED`)** and requires `order_SIM_` order ids (`403 SIMULATOR_ORDER_REQUIRED`). Real `razorpay` signature verification is in code, but **live Razorpay KYC, real UPI/card capture, AutoPay mandate creation, and Razorpay dashboard webhook delivery are NOT verified** (they require real merchant credentials and `[APPROVAL]`). Never mark a payment `paid` from browser redirect alone.

### Auth & MFA
- Uses `@supabase/ssr` cookie sessions. Server authorization uses `supabase.auth.getUser()` (`requireUser` in `src/lib/auth.ts`).
- Email/password sign-up, password reset, guest anonymous sign-in and **guest → verified email upgrade keeping the same UUID** are verified against a real **GoTrue** server running locally (autoconfirm ON in local GoTrue config). `GOOGLE_OAUTH_ENABLED` controls the **Continue with Google** button. In **this sandbox's live preview**, Google OAuth **is configured on local GoTrue** (`external.google=true` verified) using the owner's Google Cloud Web Client credentials stored only in gitignored `.env.local` (`scripts/start-local-preview.sh` passes them plus `PORT=9999` to GoTrue): button → `/authorize` → `302` to Google → real `accounts.google.com` sign-in page verified with Playwright; `/auth/callback` cookie exchange and `/complete-profile` 18+ flow verified with temporary test users (cleaned up afterwards). Signing in with a real Google account itself happens in the user's browser. For a hosted Supabase project or setting it up elsewhere see **`docs/GOOGLE_SIGNIN_SETUP.md`**; hosted production Google OAuth is still **unverified**. Hosted Supabase email verification/autoconfirm settings must be configured deliberately for production (buying paid plans requires verified email or recent auth per policy — see `EMAIL_VERIFICATION_REQUIRED`).
- Sensitive actions (account deletion `DELETE /api/account`, full data export) require `requireRecentReauth`: either matching account password checked via a fresh non-cookie Supabase client, or a Supabase-Auth-**verified** token (`auth.getUser()`) whose `last_sign_in_at` (verified user record from Supabase Auth) is within **10 minutes**.

### Email & Telemetry
- Resend integration exists (`src/lib/email/resend.ts`, durable email job types). Without `RESEND_API_KEY`, no email is claimed delivered.
- **Sentry and PostHog are not wired into `src/` in this MVP.** Set up external uptime checks / error tracking manually (see launch checklist) — setting `SENTRY_DSN` alone will not produce telemetry.

---

## 4. Security architecture (enforced on server and in Postgres)

- **14 SQL migrations** in `supabase/migrations/` (`20261221000001`–`20261221000014`) + idempotent `supabase/seed.sql` (`ON CONFLICT DO NOTHING`, no fake users, payments or testimonials).
- RLS enabled on application and storage tables; privileged money/credit/entitlement writes revoked from `anon` and `authenticated` (and tested: 12–15 in `test:rls`). Sensitive RPCs (`record_duplicate_payment_refund`, credit reservation/refund, `apply_payment_capture`, admin metrics, etc.) execute only as `service_role` (13 RPCs checked in test 22–23).
- `protect_profile_fields` trigger stops clients from changing `status`, deletion timestamps, referral or guest-expiry fields while allowing ordinary profile edits (test 18).
- `audit_logs` requires admin **and** AAL2 JWT claim to read, and an append-only trigger blocks UPDATE/DELETE even for table owner (tests 19–20).
- Migration 14 (`jwt_role_self_contained.sql`) makes `public.jwt_role()` read `request.jwt.claim.role` / `request.jwt.claims` GUCs directly so SQL inlining never needs `USAGE` on the `auth` schema on Supabase-hosted-like DBs where `auth` USAGE is restricted (fixed `42501 permission denied for schema auth` on local Supabase-like clusters).
- `src/proxy.ts` sets per-request CSP nonces (`nonce-... 'strict-dynamic'` posture on script tags), blocks cross-site mutating `/api/*` requests via Origin vs Host / `NEXT_PUBLIC_SITE_URL` verification (except `/api/webhooks/` and `/api/internal/jobs`, which use HMAC/Bearer secrets), and adds `Cache-Control: no-store` + `X-Robots-Tag: noindex` on private routes.
- CSRF: mutating browser API calls in tests send matching `Origin` header. Upload inspection checks file magic bytes and enforces 5 MB / 10-page limits.

---

## 5. Quick start locally

Prerequisites: Node (`package.json` `engines.node` declares `>=22.12.0`; the build & full suite also ran on sandbox Node `20.20.2`), npm, and a PostgreSQL 17 cluster (either local binaries at the paths `scripts/start-local-preview.sh` checks — `/tmp/qg-root/usr/lib/postgresql/17/bin`, `/tmp/qg-bin/postgrest`, `/tmp/qg-bin/auth` — or your own Postgres 17 + PostgREST + Supabase Auth (GoTrue) instance, or Supabase CLI local stack).

1. **Copy environment template:**
   ```bash
   cp .env.example .env.local
   ```
   Edit `.env.local` so `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` and `SUPABASE_DB_URL` point to your Supabase project (hosted or local). For local no-cloud dev with the repo's test harness (Postgres on `55432`, gateway on `54321`), `.env.local` values used in this workspace are documented in `docs/DEPLOYMENT_RUNBOOK.md`.

2. **Install packages:** `npm ci` (`.npmrc` has `legacy-peer-deps=true` and exact-pinned dependencies).

3. **Start local stack + preview** (never drops or wipes your database; applies migrations and `seed.sql` idempotently):
   ```bash
   bash scripts/start-local-preview.sh --build   # starts/reuses PG, PostgREST, GoTrue, local gateway, builds, serves 0.0.0.0:3000
   # subsequent starts without rebuilding:
   npm run stack:local
   ```
   On memory-constrained hosts (≈2 GB RAM, 0 swap) `scripts/start-local-preview.sh` pre-warms `.next/cache/.tsbuildinfo` with `tsc` and builds Next with `--max-old-space-size=800` to avoid OOM. `scripts/bootstrap-local-db.sh` only runs `supabase/tests/prelude-plain-pg.sql` when the DB lacks `auth.users` / Supabase roles — never run that prelude manually on hosted Supabase.

4. **Open** `http://localhost:3000` (bound to `0.0.0.0:3000` for remote preview proxies).

### All verification commands

| Command | What it checks |
|---|---|
| `npm run lint` | ESLint with `--max-warnings=0` (no `any`, no non-null assertions where banned, hooks rules) |
| `npm run typecheck` | `tsc --noEmit` strict TypeScript (`noUncheckedIndexedAccess: true`), includes E2E specs |
| `npm test` / `npm run test:coverage` | 63 Vitest unit tests across 7 files; coverage thresholds enforced on the 5 core domain files |
| `npm run test:rls` | 25 SQL RLS / privilege / trigger / RPC tests on brand-new temp DBs (dropped afterwards) |
| `npm run test:exports` | 9 SQL scenarios for plans/entitlements/invoices/refunds/RLS/retention/account purge on isolated temp DBs |
| `npm run build` | Production Next.js build |
| `npm run verify` | `lint && typecheck && test && test:rls && build` (needs `TEST_DATABASE_URL` reachable; on low-RAM hosts pre-warm `tsc` or use `start-local-preview.sh --build`) |
| `npm run test:e2e` | Playwright (`desktop` 1440×960 and `mobile-360` 360×800 touch): D1–D7 and M1–M3 (10 journeys total) |

To run SQL tests against this sandbox's local Postgres (`127.0.0.1:55432`):
```bash
export TEST_DATABASE_URL="postgres://postgres:LocalOnlyDbPass123!@127.0.0.1:55432/postgres"
npm run test:rls && npm run test:exports
```
`scripts/lib/test-db.mjs` creates random `qg_rls_test_*` / `qg_exp_test_*` databases and drops **only** the temp databases it created — never your `postgres` database.

### Running Playwright against a running preview
```bash
PLAYWRIGHT_SKIP_WEBSERVER=1 PLAYWRIGHT_BASE_URL=http://127.0.0.1:3000 \
  npx playwright test --project=desktop --project=mobile-360 --reporter=list
```
In CI (`.github/workflows/ci.yml`) automated jobs run lint, typecheck, unit coverage, `test:rls` (25), `test:exports` (9) and `next build` against a plain `postgres:17` service (isolated prelude creates the needed roles/schemas). Full Playwright requires real GoTrue Auth (anonymous sessions, password login and TOTP MFA) and PostgREST — run it against a Supabase-backed preview as shown above. See `docs/TESTING.md`.

---

## 6. Locally verified test results (measured in this workspace)

- **Unit + coverage (`npm run test:coverage`):** **63 / 63 passed** (7 files). Coverage on gated files: **99.72% statements**, **97.65% branches**, **100% functions**, **99.83% lines** (thresholds: 90 / 82 / 85 / 90). Gated files: `src/features/ats/scoring.ts`, `src/lib/billing/entitlements.ts`, `src/lib/billing/pricing.ts`, `src/lib/billing/payment-policy.ts`, `src/lib/ai/fact-validator.ts` (plus unit tests on `reauth.ts` password/token checks).
- **RLS SQL (`npm run test:rls`):** **25 / 25 passed** (with all 14 migrations including migration 14).
- **Export/billing/retention SQL (`npm run test:exports`):** **9 / 9 passed**.
- **Playwright E2E (Chromium rev 1247, production `next start` on `0.0.0.0:3000`):** **10 / 10 passed**:
  - Desktop (7): D1 guest draft reload + cloud sync + free PDF / Pro paywall + email upgrade keeping UUID & 15 credits; D2 ₹149 purchase via simulator + unlock + duplicate capture auto-refund keeping original + post-download refund refusal; D3 Pro ₹299 fixed-term pass + cancel keeps period-end access + technical-failure refund manual review; D4 public ATS & cover letter guest vs signed-in rules, 1/day 429 limits, CSRF 403, 6 active / 9 inactive templates (server rejects inactive slug with 422 `TEMPLATE_UNAVAILABLE`), security headers; D5 7-day deletion schedule + undo via Settings UI (DB `deletion_pending`, no hard delete during window); D6 `/admin` denied to non-admin, AAL1 admin held at MFA gate, real TOTP enrol+verify gives AAL2 and audited admin action; D7 **real `axe-core` WCAG 2.1 A/AA scan = 0 violations on 9 routes**, 0 horizontal overflow at 1440px, keyboard focus and keyboard activation of editor sections.
  - Mobile 360px (3, `isMobile: true`, `hasTouch: true`, dpr 2): M1 local draft survives reload, Live preview toggle & paper select fits 360px, cloud sync, free PDF download `%PDF-` bytes and `Your file is ready`, ≥44px tap targets, zero horizontal overflow (including `/edit?tab=export` and Format cards fitting 360px); M2 ₹299 `pro_monthly` fixed-term purchase via UI → Billing pass state → API cancel preserves access → 7-day deletion & undo; M3 public ATS result card at 360px, FAQ `#faq-search` refund search, 15 public/SEO/legal routes HTTP 200 with no horizontal overflow, robots/sitemap, non-admin `/admin` 403 notice.
- **Known UI/a11y fixes made during Phase 8/9 verification:** editor inner grid uses `grid-cols-[minmax(0,1fr)]` below `lg` (fixes implicit `auto` track expanding 4px past 360px); removed nested `<header>`/`<main>` landmarks inside `/app` layout's landmarks; replaced non-panel-bound tab buttons with an accessible `role="group"` + `aria-pressed` button group; fixed preview placeholder contrast (`#64748B`), ATS counter contrast (`text-slate-600`), focusable scrollable preview region (`role="region"`, `tabIndex={0}`); fixed `ExportControls` inner preview grid track (`grid-cols-[minmax(0,1fr)]`) and hid duplicate mini-preview on phones so DOCX/PDF cards and the accuracy checkbox stay inside 360px.

---

## 7. Explicitly NOT verified locally (do not claim otherwise in marketing or launch reports)

Per `IMPLEMENTATION_PLAN.md` §6 and PRD §35, these require external accounts, money, devices or humans and remain open:

1. **Razorpay live sandbox & production money flow:** live/test merchant KYC approval, real UPI/card capture (`razorpayOrderId` from Razorpay servers), real Razorpay dashboard webhook delivery and retries, AutoPay recurring mandates (needs `razorpay_plan_id` configured in Razorpay and approved), real money refund settlement. Locally verified only with `order_SIM_*` simulator + real HMAC-signed local simulator webhooks (`is_test=true`).
2. **External AI vendors:** Gemini, OpenAI, Anthropic API keys were not present — external model calls, vendor latency and vendor billing rates are **untested**. Local fallback rearranges only the user's own text and is labelled honestly.
3. **Email delivery & DNS:** Resend live API send, domain SPF / DKIM / DMARC records on `mail.queensguard.tech` and inbox placement — **unverified** (no `RESEND_API_KEY`). Google OAuth in **production/hosted Supabase** (`docs/GOOGLE_SIGNIN_SETUP.md` — local GoTrue preview IS configured with real Google Client ID/Secret and verified up to Google's sign-in screen, full Google login to be completed in user's browser; hosted project creation via connector hit `SaidulAlom`'s 2-active-free-projects limit) and production email confirmation templates (local GoTrue runs `GOTRUE_MAILER_AUTOCONFIRM=true`).
4. **Human / physical / external audits:** physical low-end Android handset test (tested in Chromium 360×800 touch emulation only), 15–20 person real user beta (PRD days 76–90 targets), 100-concurrent-user load test, external penetration test, off-platform backup-restore drill against hosted Supabase/Vercel.
5. **Operational integrations not wired or not configured:** Sentry & PostHog are **not wired in code**; live uptime monitor & Search Console sitemap submission not done; Vercel Pro deployment in `bom1` and production domain `resume.queensguard.tech` HTTPS not provisioned here.
6. **Legal / tax sign-off:** GST registration position (currently seeded unregistered → ₹0 GST on invoices), legal review of Privacy/Terms/Refund text and trademark/company-name availability must be reviewed by the operator / qualified CA/legal counsel before public launch (PRD Appendix B).
# Queen-s-Guard-AI-Resume-Builder
