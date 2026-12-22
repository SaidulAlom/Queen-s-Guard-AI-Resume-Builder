# Testing Guide & Verified Matrix

All commands run from repository root `/home/user` (or wherever you clone the repo). Tools required: Node (22 recommended for CI; ran on Node 20.20.2 in sandbox too), npm dependencies installed (`npm ci`), and for SQL tests a PostgreSQL 17 superuser connection.

---

## 1. Static checks, unit tests and coverage

```bash
npm run lint            # eslint . --max-warnings=0
npm run typecheck       # tsc --noEmit (strict, noUncheckedIndexedAccess; also typechecks tests/e2e/*.ts)
npm test                # vitest run (63 unit tests in tests/unit/*.test.ts)
npm run test:coverage   # vitest run --coverage (enforces thresholds below)
```

`vitest.config.ts` coverage `include` gates 5 core domain modules:
| File | Thresholds (lines / stmts / branches / funcs) | Last measured |
|---|---|---|
| `src/features/ats/scoring.ts` | 90 / 90 / 82 / 85 (global thresholds applied to these files) | 100% lines, 99.75% stmts, 96.3% branch, 100% funcs |
| `src/lib/billing/entitlements.ts` | same | 100 / 100 / 100 / 100 |
| `src/lib/billing/pricing.ts` | same | 100 / 100 / 100 / 100 |
| `src/lib/billing/payment-policy.ts` | same | 98.38% lines, 98.48% stmts, 97.91% branch, 100% funcs |
| `src/lib/ai/fact-validator.ts` | same | 100 / 100 / 98.05 / 100 |
| **All gated files together** | `90 / 90 / 82 / 85` | **99.83% lines, 99.72% stmts, 97.65% branch, 100% funcs** |

Unit test files:
- `tests/unit/ats-scoring.test.ts` (17 tests — deterministic scoring components, JD required vs nice-to-have keywords 2× weight, 70→100 normalisation without JD, keyword synonym map, score invariance when optional AI is not involved).
- `tests/unit/fact-validator.test.ts` (15 tests — rejects invented numbers/metrics/companies/dates/skills/degrees, allows user-supplied facts, blocks prompt-injection leaks).
- `tests/unit/entitlements.test.ts` (4 tests — plan grant logic, lifetime-vs-period-scoped resume grants, free vs pro formats).
- `tests/unit/billing-pricing.test.ts` (6 tests — rupee/paise math, coupons, caps, minimum payable floor).
- `tests/unit/payment-policy.test.ts` (4 tests — base eligibility windows and plan kind rules; plus `billing-edge-cases.test.ts` 13 tests covering refund reason codes, duplicate-charge detection, fixed-term pass expiry, coupon/invoice edge cases).
- `tests/unit/reauth.test.ts` (4 tests — `requireRecentReauth` security contract: correct password verified for same `user.id`, wrong password → `403 REAUTH_FAILED` without fallback, forged/rejected JWT via `getUser(token)` → `403 REAUTH_REQUIRED`, valid `last_sign_in_at` < 10 min allowed while 25 min old is rejected).

Note on sandbox Node 20: if a Vitest test fails under Node 20.20.2, Vitest 5's error reporter calls `Map.groupBy` (not in Node 20, present in Node 21+), which can obscure the formatted stack trace (`TypeError: Map.groupBy is not a function`). Use Node 22 (as CI does, `engines.node >= 22.12.0`) or run the specific test file directly (`npx vitest run tests/unit/reauth.test.ts`) to avoid `formatErrorAttempts` grouping.

---

## 2. PostgreSQL RLS & SQL scenario suites (isolated temporary databases)

Run against any reachable PostgreSQL 17 superuser URL via `TEST_DATABASE_URL` (or `SUPABASE_DB_URL` / `DATABASE_URL`):
```bash
# Example in this sandbox's local cluster on port 55432:
export PATH="/usr/local/bin:/usr/bin:/bin:$PATH"
export TEST_DATABASE_URL="postgres://postgres:LocalOnlyDbPass123!@127.0.0.1:55432/postgres"

npm run test:rls      # 25 checks (scripts/test-rls.mjs)
npm run test:exports  # 9 scenarios (scripts/test-exports.mjs)
```
- Both use `scripts/lib/test-db.mjs` (`createIsolatedTestDatabase`): creates a fresh random database, applies `supabase/tests/prelude-plain-pg.sql` **if `auth.users` does not exist**, applies all 14 migrations in transactions, runs `supabase/seed.sql`, executes checks under real `SET LOCAL ROLE anon` and `SET LOCAL ROLE authenticated` (with `request.jwt.claim.sub` / `aal` GUCs set inside `BEGIN` and rolled back after each case) plus `asServiceRole` only for privileged server-side setup/calls, and drops only that temporary DB afterwards.
- Verified result here: **RLS 25/25 passed** (all 14 migrations present, `pgcrypto` in schema `extensions`) and **Exports/billing/retention 9/9 passed**.

What `test:rls` proves (25 checks):
1. `anon` sees exactly 4 active plans at ₹0/₹149/₹299/₹1,499 and not inactive ₹99/₹199 rows.
2. `anon` sees exactly 6 active templates, 0 inactive.
3. `app_settings` RLS shows only `is_public=true` rows to `anon` (billing secrets, MFA requirement and AI runtime config hidden).
4. `security_invoker` view `products` respects `plans` RLS.
5. `anon` cannot read `profiles`/`payments`/`credit_ledger` or insert `orders` (table privileges absent).
6. Authenticated User A sees only own rows across 12 personal/financial tables; User B cannot read or write A's linked facts (`WITH CHECK` enforces resume ownership, test 8).
7. `security_invoker` views (`credit_ledger`, `products`, `templates`) respect RLS for `authenticated`.
8–9. Client cannot insert a fact on someone else's resume, nor create a resume referencing an inactive template (`templates_public_active_select` + `WITH CHECK`).
10. Free plan **1 active cloud resume** quota enforced by DB trigger even on direct client `INSERT`.
11. Client cannot self-insert `admin` into `user_roles`.
12–17. Clients (`authenticated`) cannot `INSERT` `payments`, `entitlements`, `ai_credit_ledger`, `resume_exports`, `invoices`, nor `UPDATE` `orders` to `paid`.
18. `protect_profile_fields` blocks client `status` change while allowing display name update.
19–20. `audit_logs` SELECT requires admin role AND `aal = 'aal2'` JWT claim; `audit_logs` is append-only (UPDATE/DELETE rejected by trigger).
21. `storage.objects` policies: owner-only read on own folder in import/export buckets, no client upload/delete grants.
22–23. 13 sensitive money/credit/refund/metrics RPCs executable ONLY by `service_role` (verified by direct call denial as `authenticated`).
24. Guest lifecycle trigger: 5 guest credits + 30d expiry → email conversion gives `+10` once (15 total lifetime, never 20) and clears `guest_expires_at`.
25. `admin_overview` RPC truth: MRR excludes fixed-term passes; revenue & payer counts exclude `is_test` rows; guests excluded from paying-conversion denominator.

What `test:exports` proves (9 scenarios):
1. `₹149` `premium_download`: lifetime PDF/DOCX/templates on ONE specific `resume_id`, 30d tailoring/CL extras expire separately, `20` light + `2` deep credits granted once, ₹0 GST invoice while unregistered, capture replay idempotent.
2. Download stamps order (`downloaded_at`); partial refund keeps unlock; full refund revokes entitlements while keeping tax invoice row.
3. `apply_payment_capture` rejects underpaid amount, currency mismatch, and Free plan checkout atomically.
4. Duplicate charge: second payment detected, refunding it leaves original payment/order/unlock untouched, reuses single `refunds` row.
5. `pro_annual` fixed-term pass: 365d entitlements (`expire_at` = period end), resume limit 25 during pass and back to 1 after period end, `300` light / `20` deep initial credits and idempotent monthly credit refresh target.
6. `pro_monthly` fixed-term pass (`access_days` not set → 30 days from `duration_days`) expires exactly at period end.
7. `resume_exports` owner-only SELECT, no client writes; 7-day `expires_at` cleanup query matches only expired rows.
8. Storage buckets private with correct size limits and MIME allowlists.
9. Account purge FK reality: profile/resumes/orders cascade with `auth.users` deletion, while `invoices` & `payments` `SET NULL user_id` keeping tax amounts and scrubbing buyer PII snapshot.

---

## 3. Playwright browser E2E (`tests/e2e/`)

### Configuration (`playwright.config.ts`)
- `workers: 1`, `fullyParallel: false`, timeout 120s per test, `expect` timeout 15s, `trace: 'retain-on-failure'`, `screenshot: 'only-on-failure'`.
- Projects:
  - `desktop` (`testMatch: /desktop\.spec\.ts$`): viewport `1440×960`.
  - `mobile-360` (`testMatch: /mobile\.spec\.ts$`): viewport `360×800`, `isMobile: true`, `hasTouch: true`, `deviceScaleFactor: 2` (so PNG screenshots are 720×1600).
- Browser binary: uses `PLAYWRIGHT_CHROMIUM_EXECUTABLE` env or pre-installed sandbox binary `/opt/playwright/browsers/chromium-1247/chrome-linux64/chrome` (`--no-sandbox`, `--disable-dev-shm-usage`) if it exists; **otherwise falls back to Playwright's default Chromium**. In an offline sandbox never run `playwright install` (it tries network). On a normal dev machine or CI runner with network run `npx playwright install --with-deps chromium` once.
- `webServer`: by default Playwright can launch `npm run start` on `PLAYWRIGHT_PORT` (default `3100`), or pass `PLAYWRIGHT_SKIP_WEBSERVER=1 PLAYWRIGHT_BASE_URL=http://127.0.0.1:3000` to test an already-running preview (what we do in this sandbox so our long-lived `start_process` server stays untouched).
- Isolation:
  - `test.beforeEach` in both specs calls `context.setExtraHTTPHeaders({ 'x-forwarded-for': randomIp() })` (IPs in `203.0.x.y` TEST-NET-3 documentation range). `getClientIp()` in `src/lib/api.ts` reads `x-forwarded-for`, so each test gets its own real 15/hour guest bucket, 1/day public ATS/CL buckets and AI minute/day limits **without weakening rate limits**. Specs also call `clearBrowserToolRateLimits(...)` before specific deterministic checks (D4).
  - `helpers.ts` `createVerifiedUser()` creates test accounts via admin GoTrue and tracks them in `trackUser()`. `afterEach` calls `cleanupTrackedUsers()` which deletes non-cascading financial/support rows tied to tracked users and deletes users via GoTrue admin API — verified leaving **0 leftover test `auth.users` rows**. Never hardcode or delete pre-existing non-tracked accounts.
  - D7 (axe-core) runs in its own `browser.newContext({ bypassCSP: true })` solely so Playwright can inject the local `node_modules/axe-core/axe.min.js` bundle via `page.addScriptTag` under the app's strict nonce CSP (app CSP itself is asserted live in D4). All other tests run with CSP enforced. Also note axe runs `wcag2a, wcag2aa, wcag21a, wcag21aa` tags (`color-contrast`, `aria-valid-attr-value`, `label`, `landmark`, etc.), expecting `violations` array to `toEqual([])`.

### How to run the full 10 journeys against a production preview
1. Ensure preview is serving latest code on `0.0.0.0:3000` with `.env.local` pointing to the local GoTrue/PostgREST gateway:
   ```bash
   bash scripts/start-local-preview.sh --build   # one-time build + start in foreground
   ```
   (or in a separate terminal / `start_process` session). Leave Postgres (`55432`), PostgREST (`3333`), GoTrue (`9999`) and gateway (`54321`) running.
2. From a second shell:
   ```bash
   PATH="/usr/local/bin:/usr/bin:/bin:$PATH" \
   PLAYWRIGHT_SKIP_WEBSERVER=1 PLAYWRIGHT_BASE_URL=http://127.0.0.1:3000 \
     npx playwright test --project=desktop --project=mobile-360 --reporter=list
   ```
   To run only one file: `... npx playwright test --project=mobile-360` (or `npx playwright test -g "D2" --project=desktop`).
   If `.env.local` DB URL differs, set `SUPABASE_DB_URL` (used by `pgQuery` in `helpers.ts`) to the Postgres connection string.

### Test catalogue and what each proves

**Desktop (`desktop.spec.ts`, 7 tests):**
| ID | Flow summary | Key proof points |
|---|---|---|
| **D1** | Guest local draft on `/app/new` → reload survives → Save to cloud → free PDF works, DOCX & Pro PDF paywalled on server → email sign-up/upgrade → keeps same user ID, credits 5 → 15 | LocalStorage persistence, guest cloud sync (`isAnonymous: true`), `%PDF-` bytes download, server 402 on unentitled export, guest→email upgrade preserves `auth.users.id` (`user_metadata`/`is_anonymous` flipped, UUID same), total light credits = 15. Clears cookies before testing `/login` so signed-in redirect doesn't skip form. |
| **D2** | ₹149 `premium_download` via `/pricing` UI button `buy-premium_download` → simulator modal (`LOCAL TEST SIMULATOR — NO REAL MONEY`) → paid unlock on target resume → duplicate capture → auto-refund keeps unlock → refund after download refused | `POST /api/checkout/order` + simulator completion activates order (`Your access is active`); grants are scoped to 1 `resume_id` (lifetime PDF/DOCX/templates on that resume); real HMAC-signed `payment.captured` webhook replay with new `pay_SIM_` ID auto-refunds the duplicate while original payment & entitlements stay (`auto_approved=true`, `duplicate_charge_auto_refunded_original_kept`); refund after paid file download rejected (`DOWNLOADED_OUTSIDE_AUTO_RULE`). |
| **D3** | `pro_monthly` (₹299) fixed-term pass purchase via API + simulator → cancel keeps access till `current_period_end` → `technical_failure` refund enters admin manual review | `provider_mode` `fixed_term` (30d non-renewing), `POST /api/subscriptions/[id]/cancel` returns `cancelled_keeps_access_until_period_end` preserving `current_period_end` (time compared with <2000ms tolerance for SQL/JSON ms precision), `POST /api/refunds/request` `{reasonType:'technical_failure', reason:...}` → 201 manual review (`TECH_FAILURE_REVIEW` / review queued, not auto-refunded), `audit_logs` contains `refund_requested_manual_review`. |
| **D4** | Public ATS & public cover-letter guest vs signed-in rules, 1/day/IP 429 limits, CSRF cross-site POST rejection, 6 active + 9 inactive templates (UI + server 422), security headers | Public ATS returns deterministic `score` and ≤3 `topFixes` (`aiUsed: false`, disclaimer), second call on same IP → `429 DAILY_LIMIT_REACHED`; public CL guest sees `Rule-based · 0 credits` label (`exact: true`), `previewText` only and lock notice (no `Copy full text`), signed-in non-anon verified user gets `fullText`; cross-site `Origin: https://evil.example` POST rejected by CSRF origin check; `/templates` shows 6 MVP active plus 9 inactive catalogue items and `POST /api/resumes` with an inactive slug → `422 TEMPLATE_UNAVAILABLE`; CSP / `X-Robots-Tag` / `Cache-Control: no-store` headers present on private routes. |
| **D5** | 7-day account deletion schedule + undo through `/app/settings` UI (`#del-password`, `#del-confirm`, `Schedule deletion (7-day undo)`) | Password re-auth (server verified); UI shows `Account deletion scheduled in 7 days` and `Deletion pending until`; DB has `profiles.status='deletion_pending'` and `scheduled_deletion_at` set while `auth.users` row still exists (not hard-deleted); `POST /api/account` undo returns active and UI shows `Deletion cancelled — welcome back!`. (Migration 14 fixed `jwt_role()` so `service_role` admin updates don't hit `42501` on `auth` schema.) |
| **D6** | `/admin` protection ladder: non-admin denied → admin at AAL1 held at MFA gate → real TOTP enrol + verify grants AAL2 and admin action writes `audit_logs` | Non-admin sees `Administrator access required` (HTTP 403 semantics); AAL1 admin sees `Two-factor authentication (aal2) required` / MFA gate and cannot call admin actions; enrols TOTP via Supabase `mfa.enroll` + `mfa.challengeAndVerify` on real local GoTrue (test computes RFC 6238 TOTP code from secret in Node), reaches `MFA aal2 verified` on `/admin`, performs admin action verified in `audit_logs`. |
| **D7** | Phase 8 accessibility: real axe-core WCAG 2.1 A/AA on 9 routes + keyboard navigation & section switching | `axe-core` 4.14.1 real DOM scan (`wcag2a`, `wcag2aa`, `wcag21a`, `wcag21aa`) finds **0 violations** on `/`, `/pricing`, `/login`, `/signup`, `/templates`, `/free-ats-checker`, `/free-cover-letter-generator`, `/faq`, `/app/new`; 0 horizontal overflow at 1440px on all 9; `/login` Tab reaches visible interactive control within 12 presses; on `/app/new?flow=general&template=ats-classic`, keyboard focus + Enter on `Editor sections` group button `Export` sets `aria-pressed="true"` and shows `Download your real PDF or DOCX` with 0 axe violations on that state too. |

**Mobile 360px (`mobile.spec.ts`, 3 tests at 360×800 touch):**
| ID | Flow summary | Key proof points |
|---|---|---|
| **M1** | `/` `/pricing` `/templates` `/login` no overflow → `/app/new?flow=fresher&template=fresher` guest local draft (`#editor-title`, `#p-fullName`) → reload keeps value → Live preview pane & paper select fit 360px → cloud sync via `Save to cloud` → `?tab=export` free PDF download via touch `.tap()` | `expectNoHorizontalOverflow` asserts `document.documentElement.scrollWidth <= 360` at home, pricing, templates, login, editor edit pane, Live preview pane (after checking `select[aria-label="Preview paper size"]`), `/edit?tab=export` and after download; ≥44px (`>= 43.5` tolerance) tap targets for `Undo last change`, `Save to cloud`, Mobile `Live preview` toggle, `Download PDF`; preview column uses `min-w-0` and editor grid `grid-cols-[minmax(0,1fr)]`; `ExportControls` fits 360px with both PDF and DOCX format radio cards fully inside 360px (`docx` card `x + width <= 360`); downloaded file starts with `%PDF-` and UI shows `Your file is ready`. |
| **M2** | Mobile user buys ₹299 `pro_monthly` fixed-term pass on `/pricing` → `/app/billing` fixed-term UI → API cancel keeps access until period end → Settings schedules deletion & undo | Pass state on Billing (`Fixed-term (never renews)`), cancellation via API preserves `current_period_end`, deletion schedule and undo strings (`Deletion pending until`, `Account deletion scheduled in 7 days`, undo success) pass on touch viewport. |
| **M3** | Mobile public ATS result card, FAQ `#faq-search` 'refund' filtering, 15 public routes HTTP 200 with 0 horizontal overflow, `robots.txt` + `sitemap.xml`, non-admin `/admin` denial | Confirms public tools render clean result UI at 360px, FAQ search finds refund policy answers, public/legal/SEO surface has zero horizontal scroll on 360px screens, robots/sitemap valid, `/admin` safely shows non-admin access denial instead of dashboard data. |

### Why full Playwright is not part of `.github/workflows/ci.yml` on bare `postgres:17`
CI runs lint, typecheck, unit coverage, `test:rls`, `test:exports` and `next build` automatically because those pass on plain Postgres 17 (verified locally with the isolated DB prelude). Browser D1/D5/D6/M1–M2 additionally require a live **GoTrue Auth server** (anonymous sign-ins, password sign-ins, `admin.deleteUser`, and TOTP MFA factor enrolment/challenge verification against real GoTrue) plus **PostgREST**. Running `test:rls`/`test:exports` on `postgres:17` proves the SQL layer; running `npm run test:e2e` on a Supabase-connected preview proves the end-to-end browser journeys. Both commands and their measured results are documented here honestly so CI never reports fake E2E passes.
