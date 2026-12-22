# Google Sign-In Setup Guide

> **CURRENT LIVE STATUS (this sandbox Live Preview on port 3000):** Google OAuth is **enabled on local GoTrue** using the project owner's real Google Web Client credentials stored in gitignored `.env.local`. Verified via Playwright: `/login` and `/signup` **Continue with Google** → local GoTrue `/authorize` → `302` to `accounts.google.com` → Google's live **Sign in with Google** page (no `redirect_uri_mismatch` or `invalid_client` error). `/auth/callback` session cookie placement and the `/complete-profile` 18+ flow were verified end-to-end with temporary users (removed afterwards). The final step — signing in with your Google email & password on `accounts.google.com` — is done by you in your Live Preview browser.
>
> **Troubleshooting if Google shows "Access blocked" (`Error 403: access_denied`) after you enter your email:** your OAuth consent screen in Google Cloud is still in **Testing** mode. Open [Google Cloud Console → OAuth consent screen → Audience](https://console.cloud.google.com/auth/audience) → **Test users** → add your Gmail address (or click **Publish app** to allow any Google account). That takes about 30 seconds and needs no app redeploy.

This guide explains exactly how Google OAuth sign-in works in QueensGuard Resume AI and how to turn it on for **(A) a hosted Supabase project** or **(B) the local preview stack in this workspace**.

## 1. How the flow works in our code

- Button visibility is controlled on `/login` and `/signup` by server env **`GOOGLE_OAUTH_ENABLED=true`** (`src/app/(auth)/login/page.tsx` and `signup/page.tsx` read `process.env.GOOGLE_OAUTH_ENABLED === 'true'` per request because both pages are `force-dynamic`).
- Clicking **"Continue with Google"** runs `getBrowserSupabase().auth.signInWithOAuth({ provider: 'google', options: { redirectTo: <origin>/auth/callback?flow=login|signup&next=..., scopes: 'openid email profile', queryParams: { prompt: 'select_account' } } })` with PKCE (`flowType: 'pkce'`, cookies named `sb-qg-auth` / `sb-qg-auth-code-verifier`, `sameSite: 'lax'`).
  - If Google provider is not enabled on the connected Supabase Auth project, the button now shows a clear error message instead of silently doing nothing. On `/signup`, ticking the **18+ / Terms** checkbox first is required for Google sign-up too.
- Google redirects to Supabase/GoTrue's **`redirect_uri`** (`.../auth/v1/callback` on hosted Supabase; `<origin>/supabase/auth/v1/callback` on our local same-origin proxy stack). GoTrue exchanges Google's code using `Client ID` + `Client Secret` and redirects the browser to our app's `redirectTo` (`/auth/callback?code=...`).
- **`src/app/auth/callback/route.ts`** calls `sb.auth.exchangeCodeForSession(code)` to write session cookies, marks `profiles.age_confirmed = true`, records `age_confirmed = true` and `terms_acceptance` consent (`POLICY_VERSION`) for `flow=signup` (because the user ticked the required 18+ checkbox on `/signup` before Google redirected), and redirects to the safe `next` path (default `/app`). For `flow=login`: returning users with `profiles.age_confirmed = true` go straight to `next`; a brand-new Google user who clicked Google on `/login` (where there is no age checkbox) is redirected once to **`/complete-profile`** to explicitly confirm 18+ (saved via `PATCH /api/profile` + `POST /api/consents` `terms_acceptance`) before entering `/app` — consent is never fabricated.
- New Google users get `public.profiles` and **`15` free light AI credits** automatically via the existing `handle_new_user` trigger (`handle_new_user` reads `full_name` from Google's metadata and inserts the 15-credit `free_signup_allowance` ledger entry), so Google sign-in works with cloud resumes, PDF export and billing's verified-email requirement (Google accounts have `email_confirmed_at` set by GoTrue from Google's verified email claim).

## 2. Creating your Google Cloud OAuth Client (needed for BOTH A and B)

I cannot create these for you — Google issues OAuth Client ID and Client Secret only inside your own Google Cloud project. All three hosted Supabase projects currently connected (`Mind Hunt`, `pharmacy management system`, `Himalaya Pharmacy`) are **unrelated apps and must never be modified**.

1. Open **[Google Cloud Console](https://console.cloud.google.com/)** and sign in with your Google account.
2. Click the project selector (top-left) → **New Project** → name it e.g. `QueensGuard Resume` → **Create** (or pick an existing project you own for this app).
3. Go to **APIs & Services → OAuth consent screen**:
   - Click **Get started** (newer console layout) or **Configure consent screen**.
   - **App name:** `QueensGuard Resume AI` · **User support email:** your Gmail.
   - **Audience:** **External** (so any Google account can sign in once published; while in **Testing** mode only Test users can sign in — for testing yourself this is fine!). · **Contact information:** your Gmail.
   - On **Scopes** (`Data Access` in new layout), add/ensure: `openid`, `.../auth/userinfo.email`, `.../auth/userinfo.profile` (standard non-sensitive scopes — no Google verification review required for these three scopes!).
   - If Audience is **Testing** and you test with another Gmail, add that Gmail under **Audience → Test users → Add users** (up to 100 test users, no review needed). To let anyone sign in later, click **Publish app** on Audience / OAuth consent screen.
4. Go to **APIs & Services → Credentials → Create credentials → OAuth client ID**:
   - **Application type:** **Web application**
   - **Name:** `QueensGuard Web`
   - **Authorized JavaScript origins:** you can add your app origins (e.g. `https://resume.queensguard.tech` or preview origin) — optional for server-side code exchange.
   - **Authorized redirect URIs:** add the exact callback URL(s) for how you will run (you can list multiple on one client):
     - **For (B) This workspace's Live Preview (local Supabase Auth / GoTrue):**  
       `https://3000-ihf2hss8bdlr01k4ioj42.e2b.app/supabase/auth/v1/callback`  
       (Optional, if you also open `http://localhost:3000` locally: add `http://localhost:3000/supabase/auth/v1/callback` too.)
     - **For (A) Hosted Supabase project:**  
       `https://<YOUR_PROJECT_REF>.supabase.co/auth/v1/callback`  
       (Replace `<YOUR_PROJECT_REF>` with your real new project's 20-character ref from its Supabase URL. **Never use `https://mbgvsnadonwlzprhfxga.supabase.co/...` — that's Mind Hunt's project.**)
5. Click **Create** → copy the **Client ID** (ends in `.apps.googleusercontent.com`) and **Client secret** (starts with `GOCSPX-`).
   - If you ever regenerate Client Secret, update it in whichever Supabase/GoTrue config you use (below).

## 3. (A) Enabling on a Hosted Supabase project

### Important constraint discovered in this workspace
Trying to create a new **free** hosted Supabase project in the connected organization (`Queen's Guard`) via the Supabase connector returned HTTP `400` from `api.supabase.com`:
> *"The following organization members have reached their maximum limits for the number of active free projects within organizations where they are an administrator or owner: SaidulAlom (2 project limit)."*

The 2 active projects are `Mind Hunt` and `Himalaya Pharmacy` (`pharmacy management system` is already paused/`INACTIVE`). **I did not pause or delete them**, because modifying those unrelated projects is forbidden.

To use a hosted Supabase project for QueensGuard, you need a project where you CAN create one:
- Option A1: In your **own** Supabase Dashboard ([supabase.com/dashboard](https://supabase.com/dashboard)), click **New project** under a Supabase organization you own that has a free-project slot (or create a new personal Supabase organization under your own account). Choose Mumbai `ap-south-1` if available.
- Option A2: Manually in your Supabase Dashboard, create a paid/other-plan project — not automated here.

Once you have a **hosted project for QueensGuard**:
1. Apply all migrations `supabase/migrations/20261221000001`–`20261221000014` and `supabase/seed.sql` to its database (via `supabase link --project-ref <ref>` + `supabase db push`, or `psql "$SUPABASE_DB_URL" -f supabase/migrations/...sql` one by one, then `supabase/seed.sql`). **Never run `supabase/tests/prelude-plain-pg.sql` on hosted Supabase.** Do not run SQL on Mind Hunt, pharmacy management system, or Himalaya Pharmacy.
2. Enable Google provider in Supabase Dashboard (Supabase's official place to hold Client Secret — **do not** put it in Next `GOOGLE_OAUTH_*` env vars on Vercel, and the Supabase connector's `update_auth_config` schema only manages email/phone/URL settings, not Google client secrets):
   - Open `https://supabase.com/dashboard/project/<YOUR_REF>/auth/providers`
   - Click **Google** → toggle **Enable Sign in with Google** ON → paste **Client ID** and **Client Secret** → **Save**.
   - Open **Authentication → URL Configuration** (`https://supabase.com/dashboard/project/<YOUR_REF>/auth/url-configuration`):
     - **Site URL:** your app's public origin (e.g. preview URL `https://3000-ihf2hss8bdlr01k4ioj42.e2b.app` for preview testing, or `https://resume.queensguard.tech` for production).
     - **Redirect URLs:** add `<YOUR_APP_ORIGIN>/auth/callback` and `http://localhost:3000/auth/callback` (plus `https://resume.queensguard.tech/auth/callback` if production).
3. App environment variables for that hosted project:
   ```env
   NEXT_PUBLIC_SUPABASE_URL=https://<YOUR_REF>.supabase.co
   NEXT_PUBLIC_SUPABASE_ANON_KEY=<anon-or-publishable-key-from-project-settings-api>
   SUPABASE_SERVICE_ROLE_KEY=<service_role-or-secret-key-from-project-settings-api>
   SUPABASE_INTERNAL_URL=
   LOCAL_SUPABASE_GATEWAY_URL=
   NEXT_PUBLIC_SUPABASE_PROXY=false
   SUPABASE_STORAGE_MODE=supabase
   GOOGLE_OAUTH_ENABLED=true
   ```
   (`GOOGLE_OAUTH_CLIENT_ID` and `GOOGLE_OAUTH_CLIENT_SECRET` are **not** read by the Next app — they belong only in Supabase Auth provider settings on hosted Supabase.)
4. Run `npm run build` and `npm run start` (or `next start`) on port 3000 and visit `/login` → **Continue with Google**.

## 4. (B) Enabling on THIS workspace's local stack (Live Preview `0.0.0.0:3000`)

Our local GoTrue v2.200 supports Google OAuth natively — verified empirically with a temporary GoTrue instance (`/settings` reported `external.google: true`, and `/authorize` issued a `302` to `https://accounts.google.com/o/oauth2/v2/auth` once Client ID, Secret and `GOTRUE_EXTERNAL_GOOGLE_REDIRECT_URI` were set).

1. In Google Cloud Console use redirect URI:  
   `https://3000-ihf2hss8bdlr01k4ioj42.e2b.app/supabase/auth/v1/callback`  
   (Also add `http://localhost:3000/supabase/auth/v1/callback` if testing on localhost directly.)
2. Add to `/home/user/.env.local` (gitignored — never committed):
   ```env
   GOOGLE_OAUTH_ENABLED=true
   GOOGLE_OAUTH_CLIENT_ID=<your-client-id>.apps.googleusercontent.com
   GOOGLE_OAUTH_CLIENT_SECRET=GOCSPX-<your-client-secret>
   ```
   Keep `NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321`, `LOCAL_SUPABASE_GATEWAY_URL=http://127.0.0.1:54321` and `NEXT_PUBLIC_SUPABASE_PROXY=true` so browser PKCE requests go same-origin through Next `/supabase/*` → local gateway `:54321` → local GoTrue `:9999`.
3. Restart local GoTrue on `:9999` so it picks up the new env (`start-local-preview.sh` reuses `:9999` if it is already listening). `start-local-preview.sh` reads those three `.env.local` variables via `loadLocalEnv` and passes `GOTRUE_EXTERNAL_GOOGLE_ENABLED=true`, `GOTRUE_EXTERNAL_GOOGLE_CLIENT_ID`, `GOTRUE_EXTERNAL_GOOGLE_SECRET`, `GOTRUE_EXTERNAL_GOOGLE_REDIRECT_URI` and `GOTRUE_URI_ALLOW_LIST` (`http://localhost:3000/**,http://127.0.0.1:3000/**,https://3000-<E2B_SANDBOX_ID>.e2b.app/**`) automatically when GoTrue is not yet listening. To restart only local GoTrue safely (keeps PostgreSQL `:55432`, PostgREST `:3333` and gateway `:54321` running untouched — never wipes DB data):
   - Find the PID listening on `9999` via `/proc` or `ss -ltnp | grep :9999`, kill that single GoTrue PID (`kill <PID>`), then run `bash scripts/start-local-preview.sh` (it starts GoTrue with Google enabled and starts the Next preview on `0.0.0.0:3000`).
   - Confirm `/settings` reports Google enabled: `curl -s -H "apikey: $NEXT_PUBLIC_SUPABASE_ANON_KEY" http://localhost:3000/supabase/auth/v1/settings` → `"google":true`.
4. Build if `src` changed, start on `0.0.0.0:3000`, open `https://3000-ihf2hss8bdlr01k4ioj42.e2b.app/login` via the Live Preview, and click **Continue with Google** — you should see Google's account chooser (`prompt=select_account`), approve email/profile scopes, return to `/auth/callback` and land in `/app` with a session and 15 light credits.
