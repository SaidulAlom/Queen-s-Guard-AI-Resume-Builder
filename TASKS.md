# TASKS — QueensGuard Resume AI

Status legend:
- `[x]` implemented in this repository and **verified locally** (command or journey named).
- `[~]` code path implemented and exercised locally with test doubles/simulator/local helper, **but live external vendor or external approval is NOT verified**.
- `[ ]` not done (requires external account, domain, money, hardware, human beta/audit, or code not yet written).

Plan reference: `IMPLEMENTATION_PLAN.md`. Detailed command and coverage numbers: `README.md` §6 and `docs/TESTING.md`.

---

## Phase 1 — Repository, architecture and design system
- [x] Read PRD and reconcile explicit prompt requirements in `IMPLEMENTATION_PLAN.md`
- [x] Initialise Git repository from empty baseline (`7034be4` initial schema/auth commit, Phase 2–9 work on working tree → committed at completion)
- [x] Next.js 16.5.3 App Router, strict TypeScript (`strict`, `noUncheckedIndexedAccess`, `tsc` typecheck of `src/` and `tests/e2e`), Tailwind CSS 4, design tokens + light/dark theme (`next-themes`)
- [x] Accessible UI primitives (`src/components/ui/`: Button `min-h-11` on `sm`/`md` (link variant intentionally compact), Input, Textarea, Select, Label, Badge, Card/Alert, Dialog/modal via Radix, `Tabs` primitive), Lucide icons, fonts (`@fontsource/inter`, `@fontsource/source-serif-4`)
- [x] Env contract separation (`src/lib/env.ts` public vs server-only env; `server-only` package guard; `.env.example` matches env keys actually read by code — cleaned model override names `AI_MODEL_*`, removed misleading unwired Sentry/PostHog/support-email vars with explicit notes)
- [x] `.env.example`, `.gitignore` excludes `.env.local` and local private data

## Phase 2 — Database, RLS, seed, auth and public website
- [x] 14 SQL migrations (`supabase/migrations/20261221000001`–`20261221000014`) covering canonical tables (21 prompt names included), supporting tables, indexes, triggers, SQL RPCs and private storage buckets/policies
- [x] RLS on every user/business table; privileged money/credit/role writes blocked for `anon`/`authenticated`; `protect_profile_fields`; append-only `audit_logs` requiring AAL2 admin to read — verified by `npm run test:rls` (25/25 checks on isolated temp DBs, with all 14 migrations applied)
- [x] Idempotent `supabase/seed.sql`: 6 plan rows (4 active: `free` ₹0, `premium_download` ₹149, `pro_monthly` ₹299, `pro_annual` ₹1499; 2 inactive: `resume_unlock_99` ₹99, `job_ready_199` ₹199), 15 catalogued templates (6 `active=true` MVP, 9 `active=false` post-MVP), `app_settings` (GST unregistered → ₹0 GST invoice) and 5 feature flags (`ai_enabled`, `payments_enabled`, `public_free_tools_enabled`, `referrals_enabled`, `subscriptions_autopay_enabled` — all `enabled=true` in DB). Feature flags are enforced in server code: `payments_enabled` in `src/lib/billing/create-order.ts`, `ai_enabled` in `src/lib/ai/gateway.ts` and `/api/account/status` (`flagEnabled`), and `subscriptions_autopay_enabled` in `src/lib/billing/checkout.ts`, `create-order.ts`, `/api/checkout/subscription` and plan display (`autopayAvailable` = flag && `plan.razorpay_plan_id` present && live Razorpay configured). Because `plans.razorpay_plan_id` is NULL for both subscription plans, checkout resolves them to `fixed_term` non-renewing passes regardless of AutoPay flag state. `/app/api` nonexistent route references avoided — all paths verified from `src/app/api/`. Zero seeded fake users, reviews, payments or revenue.
- [x] Migration 14 `jwt_role()` self-contained on JWT GUCs (no `auth.role()` SQL-inline dependency) — verified on Supabase-like local cluster where `auth` schema USAGE is restricted (fixes D5 `42501` without widening `auth` ACL or disabling `protect_profile_fields`)
- [x] Supabase SSR cookie clients, `requireUser()` via `getUser()`, anonymous guest sessions (`/api/session/guest`, IP-limited 15/hour), email/password login, password reset/forgot pages, Google OAuth callback route (`GOOGLE_OAUTH_ENABLED=false` locally), 18+ consent flow (`/api/consents`)
- [x] Verified locally against real running GoTrue: sign-in via UI, guest → verified email upgrade keeps `uid` and tops up to 15 light credits (`+10` once, guest expiry cleared — D1 and RLS test 24)
- [x] Full public website: `/`, `/pricing`, `/features`, `/how-it-works`, `/about`, `/templates`, `/templates/[slug]`, `/resume-examples`, `/resume-examples/[profession]`, `/free-ats-checker`, `/free-cover-letter-generator`, `/for-colleges`, `/faq`, `/contact`, `/guides`, `/blog`, `/guides/[slug]` (only `Guide` kind, others 404; `dynamic = 'force-dynamic'` so no SSG/dynamic cookie error), `/blog/[slug]` (only `Blog` kind, others 404), `/privacy`, `/terms`, `/refunds`, `/delete-account`, `/login`, `/signup`, `/forgot-password`, `/reset-password`, `/verify`, `/org`
- [x] No fabricated testimonials, customer counts, ratings or revenue numbers; fictional sample people (`FICTIONAL_EXAMPLES`, e.g. `example.com` email domains) labelled on public example pages

## Phase 3 — Dashboard, guest local draft, editor, versions and import
- [x] App shell `/app/*` (dashboard `/app` + `/dashboard` redirect, Billing, Cover letters, New resume, Resume detail/edit/analyze, Settings, Tools, Referrals); `/app` redirects unauthenticated visitors cleanly while allowing explicit guest start from editor
- [x] Browser-local guest draft (`localStorage`) survives reload (`#p-fullName` persistence verified in D1 and M1), then explicit cloud sync (`Save to cloud`) creating guest Supabase session + cloud resume
- [x] Resume CRUD, duplicate, soft-delete with 7-day restore window, version snapshots + `VersionsModal` restore, `version` conflict check on `PATCH /api/resumes/[id]`
- [x] Full section editor with Zod schema, section reordering (`@dnd-kit` + keyboard up/down controls) and section visibility toggles, undo/redo stack (verified Undo button ≥44px in M1)
- [x] Design controls (template switch, typography/margin/spacing/accent), A4 / Letter paper size in editor and export
- [x] Guided-question chat builder (fresher flow: question → user real answer → parsed suggestion card requiring **"Confirm & put in my resume"** before mutating content)
- [x] Import upload API (`/api/imports`, `/extract`) with 5 MB size, 10-page, MIME allowlist and magic-byte checks; 24-hour expiry on originals + extracted text/draft cleared on cleanup (`runner.ts`)

## Phase 4 — 15 template definitions, live preview, real PDF/DOCX and paywall rules
- [x] All 15 template variants defined in catalog & renderer config (`src/features/templates/`), 6 MVP active + 9 inactive labelled in gallery (`MVP` vs `Catalogued — inactive for launch`), class badges ATS / Visual and Free / Pro tier badges
- [x] Live DOM preview and server PDF share template engine config; PDF uses `@react-pdf/renderer` with selectable text (never raster images) and embedded fonts; DOCX uses `docx` with real Word headings/bullets
- [x] Multi-page layout and A4/Letter sizing, page numbers, clean page-break handling
- [x] Server-enforced export authorization (`/api/export`), placeholder blocking (`422 PLACEHOLDERS_REMAIN`), accuracy attestation required, 10-minute signed download URLs from private storage
- [x] Paywall truth verified in E2E: Free PDF on Free templates downloads real `%PDF-` bytes (D1 desktop, M1 mobile); Pro template (`software-engineer`) PDF locked on Free unless basic-layout option used; DOCX gated (`402`) on Free; `premium_download` unlocks PDF+DOCX+templates **on 1 specific `resume_id` for lifetime** while 30d extras expire separately (`test:exports` scenario 1, D2)
- [x] Cover letter editor/studio + cover letter PDF/DOCX export under `coverLetterExport` / `cover_letter` entitlements

## Phase 5 — AI gateway, credits, fact validator, ATS and public tools
- [x] Provider-independent gateway registry (`gemini` default, `openai`, `anthropic`) with prompt registry & versions, 12+ structured tasks + guided chat, Zod validation, PII minimisation, prompt-injection delimiters, fact validator + corrective retry, credit reservation/commit/refund RPCs and credit refund on failure — tested by unit tests (`fact-validator.test.ts` 15 tests, coverage 100% lines on fact validator) and RLS tests on `ai_credit_ledger`
- [~] External AI vendor calls to Gemini/OpenAI/Anthropic HTTP APIs — code implemented in `src/lib/ai/` (`gateway.ts`), **not called live locally** because no API keys are set. Local fallback is deterministic local helper that rearranges user's own words (transparent UI labels; `aiUsed: false` on rule-based public tools).
- [x] Pure deterministic ATS model (`src/features/ats/scoring.ts`: 20/15/30/10/15/10 weights → 70 or ×100/70 normalisation without JD), ranked actionable fixes, required disclaimer — `ats-scoring.test.ts` (17 tests, score invariance covered, ~99.75% stmt / 96.3% branch coverage on `scoring.ts`)
- [x] Saved ATS analysis in editor Analyze tab (`Rule-based · 0 credits` label verified in D4 context and ATS panel), public ATS checker (`/free-ats-checker`, `/api/public/ats-check`: 80–60,000 chars, `consent:true`, 1/day/IP → 429 `DAILY_LIMIT_REACHED`, max 3 `topFixes`) — D4 desktop, M3 mobile card rendering
- [x] Public cover-letter generator: rule-based `aiUsed:false`, 1/day/IP, guest/anon `previewText` only while non-anon signed-in users get `fullText` — D4 verified UI strings and server JSON
- [x] Spend cap & rate limits on AI: per-IP minute/day limits (`ai_ip_min` 20/min, `ai_ip_day` 100/day) and `AI_DAILY_SPEND_CAP_INR` cost guard (`USD_INR_RATE` default 84 used only for metering); DB `app_settings` AI spend settings

## Phase 6 — Pricing, checkout, webhooks, invoices, cancellation and refunds
- [x] DB-driven plans and pricing on `/pricing` & checkout cards (active ₹0 / ₹149 / ₹299 / ₹1,499 only; ₹99 & ₹199 rejected with 422 `PLAN_UNAVAILABLE`)
- [x] Server-side order creation (`POST /api/checkout/order` with `Idempotency-Key` 8–160 chars), amount/currency verified server-side from `plans.price_paise` (underpaid/mismatched currency/free checkout rejected atomically — `test:exports` scenario 3)
- [x] Fixed-term non-renewing passes when `plans.razorpay_plan_id` IS NULL — labelled `Fixed-term (never renews)` on Billing, 30d/365d entitlement expiry (`untilPeriodEnd`), never counted in MRR (`admin_overview` RPC, `test:exports` scenarios 5–6 and RLS test 25)
- [x] Razorpay order/webhook verification: HMAC-SHA256 on raw webhook body, `payment_events` idempotency, `payment.captured` processing — tested locally via simulator (`is_test=true`) and real local HMAC-signed requests to `/api/webhooks/razorpay` (D2, D3, `test:exports` scenarios 1–4)
- [x] Duplicate capture protection: duplicate payment auto-queues inline auto-refund (`duplicate_charge_auto_refunded_original_kept`) while keeping original payment, order and unlock — D2 and `test:exports` scenario 4
- [~] Live Razorpay API SDK calls, real UPI/card capture, real Razorpay webhook deliveries from `api.razorpay.com`, and Razorpay AutoPay subscriptions (`/api/checkout/subscription` path exists, but `razorpay_plan_id` unset on plans and KYC/live credentials absent) — NOT verified with real Razorpay sandbox/production credentials.
- [~] Browser callback payment confirmation (`/api/checkout/verify`) — code verifies with Razorpay when keys exist and returns `503 PAYMENT_PROVIDER_NOT_CONFIGURED` locally without keys (verified response code locally); never activates from browser callback alone. Live provider verification pending credentials.
- [x] Invoices: sequential Indian FY numbering, ₹0 GST while GST-unregistered setting holds (`app_settings`), PDF invoices, invoice rows preserved (`user_id` SET NULL) with scrubbed `buyer_snapshot` on account erasure (`test:exports` scenarios 1, 9)
- [x] Billing UI (`/app/billing`): plan/pass status, invoices, cancel flow, refund requests. Fixed-term cancel preserves access to period end (`POST /api/subscriptions/[id]/cancel` → `cancelled_keeps_access_until_period_end`, M2). Refund request policy codes verified (`NOT_A_DUPLICATE_CHARGE`, `TECH_FAILURE_REVIEW`, `SEVEN_DAY_UNDOWNLOADED`, `DOWNLOADED_OUTSIDE_AUTO_RULE`, `ALREADY_REFUNDED` — D2, D3 and unit tests)
- [x] Refund actions by admin require role checks and write audit log (`refund_requested_manual_review` and related actions in D3)

## Phase 7 — Admin, jobs, email queue and retention
- [x] `/admin` protected by `admin` role in `user_roles` **AND** `aal2` assurance level (`user.aal` read from GoTrue `getAuthenticatorAssuranceLevel()`, not cookie claim). Non-admin denied; AAL1 admin shown MFA requirement — D6
- [x] Real TOTP MFA enrolment + verification against local GoTrue grants AAL2 and unlocks `/admin` (`MFA aal2 verified`), admin mutation writes `audit_logs` — D6
- [x] `admin_overview` SQL RPC returns real DB metrics: fixed-term passes excluded from MRR, `is_test` rows excluded from revenue/payer counts, guests excluded from conversion denominator — RLS test 25
- [x] `/api/internal/jobs` secured by `verifyCronBearer` (`CRON_SECRET` ≥32 random chars recommended), handles GET (Vercel Cron in `vercel.json` `bom1`, schedule `*/15 * * * *`) and POST (`mode: 'due_jobs'|'retention'|'all'`); durable job leases, retries and `dedupe_key`
- [x] Retention maintenance verified in code/tests: imports deleted after 24h (files removed, `extracted_text` and `draft_content` nulled, status `deleted`); soft-deleted resumes purged after 7d (rows + export files); export files expired after 7d (`expires_at`); AI usage metadata purged after 180d (credit ledger preserved); 30-day inactive anonymous guests purged (never non-anon users); accounts past 7-day deletion undo window purged with tax-ledger numbers retained and PII scrubbed (`test:exports` scenarios 7, 9)
- [x] Account deletion 7-day schedule + undo in Settings (`status='deletion_pending'`, `Account deletion scheduled in 7 days`, `Deletion pending until`, `Deletion cancelled — welcome back!` — D5 desktop and M2 mobile; DB verified `auth.users` row not hard-deleted during window)
- [x] Data export endpoint (`/api/account/export`, protected by recent reauth) and consent endpoints (`/api/consents`, `/api/profile`) present
- [~] Live Resend transactional email sending and inbox delivery: code (`src/lib/email/resend.ts`, durable `jobs` email handlers) present, **unverified live** without `RESEND_API_KEY`. Without key, jobs end `cancelled` with `EMAIL_PROVIDER_NOT_CONFIGURED` (never fake-delivered). Also `reauth.ts` hardened to check server-verified `last_sign_in_at` via `auth.getUser()` (unit-tested in `tests/unit/reauth.test.ts`).

## Phase 8 — SEO, content, security headers and accessibility
- [x] Canonical URLs (`publicMetadata` / `canonicalBaseUrl`), Open Graph metadata, `sitemap.xml` and `robots.txt` verified (M3), structured data on public pages (`src/lib/seo.ts`)
- [x] Profession resume examples (`FICTIONAL_EXAMPLES`, original fictional profiles) and guides/blog content (`src/lib/content/articles.ts`, `articles-extra.ts`)
- [x] Security headers & CSP nonce in `src/proxy.ts`, `no-store` and `noindex` on private routes (`Cache-Control` / `X-Robots-Tag` asserted in D4), `poweredByHeader: false`
- [x] CSRF Origin enforcement on mutating `/api/*` except signed webhooks and Bearer cron (cross-origin POST rejected — D4)
- [x] Fixed real accessibility issues found by running axe-core in Chromium: nested `<main>`/`<header>` landmarks removed in `ResumeEditor`; 5 editor tabs replaced with `role="group"` + `aria-pressed` buttons (fixing dangling Radix `aria-controls`); preview placeholder colour `#94A3B8` → `#64748B` and ATS character counter `text-slate-400` → `text-slate-600` for WCAG contrast; preview scroller given `role="region" aria-label="Resume layout preview (scrollable)" tabIndex={0}` (fixes `scrollable-region-focusable`); `ExportControls` `grid-cols-[minmax(0,1fr)]` and `min-w-0` containment
- [x] Real `axe-core` 4.14.1 assertions in E2E (`runAxeViolations` in `tests/e2e/helpers.ts`, called in D7 with `wcag2a`, `wcag2aa`, `wcag21a`, `wcag21aa` tags expecting `toEqual([])`) on `/`, `/pricing`, `/login`, `/signup`, `/templates`, `/free-ats-checker`, `/free-cover-letter-generator`, `/faq`, `/app/new` **and** after switching to Export panel — **0 violations on all**, plus keyboard Tab focusability and keyboard Enter activation of Export section (`aria-pressed="true"`), and 1440px overflow check on all 9 routes — **D7 passed**
- [x] Mobile 360×800 overflow = 0 on `/`, `/pricing`, `/templates`, `/login`, `/app/new`, Live preview pane, `/edit?tab=export` after download and 15 public pages in M3 (fixed 4px `auto` grid track overflow on `/app/new` and 539px export preview overflow on `/edit?tab=export`)
- [~] Lighthouse lab/field scores, bundle budget audit on physical hardware, Vercel Edge performance: not measured with Lighthouse CLI here (manual/mobile viewport, contrast and overflow checks done).

## Phase 9 — Automated suites, CI, docs, truth and release hygiene
- [x] Vitest unit suite: **63 tests passing** in 7 files (`ats-scoring`, `entitlements`, `billing-pricing`, `payment-policy`, `billing-edge-cases`, `fact-validator`, `reauth`); `npm run test:coverage` passes coverage gate (`99.72%` stmts, `97.65%` branch, `100%` funcs, `99.83%` lines on the 5 gated files)
- [x] PostgreSQL SQL tests on isolated temporary DBs (auto-created and dropped, never wiping dev DB): `npm run test:rls` **25/25** and `npm run test:exports` **9/9** (including migration 14 on both plain-PG prelude and live Supabase-like DB)
- [x] Playwright E2E on Chromium rev 1247 (production build on `0.0.0.0:3000`): **D1–D7 (desktop, 7/7) and M1–M3 (mobile-360, 3/3) = 10/10 passing**; per-test `X-Forwarded-For` isolation so real per-IP rate limits are still enforced yet never cross-contaminate tests; `cleanupTrackedUsers` verified leaving 0 leftover `auth.users` test users
- [x] `scripts/bootstrap-local-db.sh` and `scripts/start-local-preview.sh` — idempotent migration/seed applier (`ON CONFLICT DO NOTHING`, never drops databases) and preview starter (`0.0.0.0` binding for live proxy preview, warm `tsc` cache + `NODE_OPTIONS="--max-old-space-size=800"` build on ~2 GB RAM hosts so Next 16.5.3 `useTypeScriptCli` build does not OOM; runs `start` without rebuild when `.next/BUILD_ID` exists and script is invoked without `--build`)
- [x] GitHub Actions `.github/workflows/ci.yml` running `npm ci`, lint, typecheck, unit coverage, `test:rls` (25), `test:exports` (9) and production `npm run build` against a `postgres:17` service on Node 22. **Honest scope note:** GitHub Actions runner execution itself is **not run here** (sandbox is offline with no GitHub remote configured); `ci.yml` SQL/unit/build steps mirror the exact local commands we ran green on Postgres 17.12. Full browser E2E is intentionally not faked in CI without GoTrue — documented in `docs/TESTING.md`.
- [x] `README.md`, truthful `TASKS.md`, `docs/PRODUCTION_LAUNCH_CHECKLIST.md`, `docs/DEPLOYMENT_RUNBOOK.md`, `docs/SECURITY_PRIVACY_RUNBOOK.md` (includes personal-data breach runbook and grievance handling), `docs/TESTING.md`, corrected `.env.example`
- [x] `npm run lint`, `npm run typecheck` and production `npm run build` passing on final source state (see final verification log / `README.md` §6)
- [x] Commit created as `QueensGuard Engineering <engineering@queensguard.tech>` on top of base `7034be4` (see `git log -1`)

---

## External verification & launch items still open (deliberately NOT marked done)

- [~] Razorpay test/live keys, merchant KYC, UPI payment collection, AutoPay `plan_id` creation, dashboard webhooks (need Razorpay merchant account approval)
- [ ] One **real** payment, invoice, refund and cancellation on live payment rails (PRD §35 item 3)
- [ ] **Local Live Preview Google sign-in:** configured with real Google Client ID/Secret in gitignored `.env.local` (`start-local-preview.sh` sets `GOOGLE` GoTrue env + `PORT=9999`); verified Playwright click on `/login` and `/signup` → GoTrue `302` → real `accounts.google.com` sign-in page (`external.google=true`); verified `/auth/callback` session cookie exchange and `/complete-profile` 18+ consent flow with temporary users (cleaned up). **Remaining (user action in own browser):** click Continue with Google in Live Preview and sign in with your Google account (if consent screen is in *Testing* mode, your Gmail must be under Test users in Google Cloud).
- [ ] **Hosted/production Google sign-in** (steps: `docs/GOOGLE_SIGNIN_SETUP.md`): create a dedicated hosted Supabase project (connector creation hit `SaidulAlom` 2-free-project limit — Mind Hunt/pharmacy projects left untouched), enable Google provider in its Supabase Dashboard, add Google Client ID/Secret there and production redirect URI, verify round-trip
- [ ] Resend domain verified and SPF, DKIM, DMARC DNS records published; live test email delivered to inbox
- [ ] Gemini / OpenAI / Anthropic paid-tier API keys set and live task/cost/latency/fact-validator runs tested (`getAiCapability().enabled === true`)
- [ ] Cloudflare Turnstile keys configured and enforced in production before turning on unauthenticated guest AI spend (`NEXT_PUBLIC_TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY`)
- [ ] Vercel Pro plan active (`bom1` region + cron every 15 min requires Pro for sub-hourly schedules), domain `resume.queensguard.tech` attached with HTTPS working
- [ ] Off-platform Postgres backup taken and **restored into a separate database once** to prove recovery (PRD §35)
- [ ] Sentry (not yet wired in `src/`) or chosen error monitoring integrated, external uptime probe on public `/` and `/pricing` (both verified returning HTTP 200), admin alert email/SMTP verified — PRD §35 item 10
- [ ] Sitemap submitted to Google Search Console and Bing Webmaster Tools for production domain
- [ ] Physical test on a low-end Android phone (not only Chromium emulation), 15–20 user human beta (PRD target: freshers from non-metro India, Tamil/Hindi/Hinglish content trust checks if languages launched later)
- [ ] Load test around 100 concurrent users on paid hosting tier, external penetration test, secret leak scan on git history (`gitleaks`/`trufflehog`), vendor price/limit re-check from PRD Appendix B (Vercel, Supabase, Resend, Gemini, Razorpay, UPI fees, FX)
- [ ] Legal/CA review of Privacy/Terms/Refund/GST position and Grievance Officer details before public launch (`docs/PRODUCTION_LAUNCH_CHECKLIST.md`)
