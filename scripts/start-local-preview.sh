#!/usr/bin/env bash
# Starts (or reuses) local Postgres, PostgREST, GoTrue and the local Supabase test gateway,
# applies migrations + seed idempotently (never drops databases), then runs Next on 0.0.0.0.
#
# Usage:
#   bash scripts/start-local-preview.sh                 # port 3000 (or $PORT), build only if missing
#   bash scripts/start-local-preview.sh --build         # force production build first
#   bash scripts/start-local-preview.sh --skip-build    # assume .next build already exists
#   PORT=3100 bash scripts/start-local-preview.sh
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

if [ -d "/tmp/node22/bin" ]; then
  export PATH="/tmp/node22/bin:$PATH"
fi
if [ -d "/tmp/qg-root/usr/lib/x86_64-linux-gnu" ]; then
  export LD_LIBRARY_PATH="/tmp/qg-root/usr/lib/x86_64-linux-gnu${LD_LIBRARY_PATH:+:$LD_LIBRARY_PATH}"
fi
export NEXT_TELEMETRY_DISABLED="${NEXT_TELEMETRY_DISABLED:-1}"
export NODE_OPTIONS="${NODE_OPTIONS:---max-old-space-size=850}"

FORCE_BUILD=0
SKIP_BUILD=0
for arg in "$@"; do
  case "$arg" in
    --build) FORCE_BUILD=1 ;;
    --skip-build) SKIP_BUILD=1 ;;
    *) echo "Unknown argument: $arg (supported: --build, --skip-build)" >&2; exit 2 ;;
  esac
done

APP_PORT="${PORT:-3000}"
export LOCAL_PORT="$APP_PORT"

RUNTIME_DIR="${LOCAL_RUNTIME_DIR:-/tmp/qg-local-run}"
mkdir -p "$RUNTIME_DIR"

tcp_listening() {
  node -e '
    const net = require("node:net");
    const port = Number(process.argv[1]);
    const host = process.argv[2] || "127.0.0.1";
    const s = net.createConnection({ port, host });
    const done = (ok) => { s.destroy(); process.exit(ok ? 0 : 1); };
    s.setTimeout(1000, () => done(false));
    s.on("connect", () => done(true));
    s.on("error", () => done(false));
  ' "$1" "${2:-127.0.0.1}" >/dev/null 2>&1
}

http_ready() {
  node -e '
    fetch(process.argv[1], { signal: AbortSignal.timeout(2000) })
      .then((r) => process.exit(r.status < 500 ? 0 : 1))
      .catch(() => process.exit(1));
  ' "$1" >/dev/null 2>&1
}

# Read local connection values from .env.local without printing secrets.
eval "$(node --input-type=module -e '
  import { loadLocalEnv, pgConnectionConfig } from "./scripts/lib/load-env.mjs";
  loadLocalEnv(process.cwd());
  const c = pgConnectionConfig(process.env);
  console.log("DB_HOST=" + JSON.stringify(c.host));
  console.log("DB_PORT=" + JSON.stringify(String(c.port)));
  console.log("GW_URL=" + JSON.stringify(process.env.LOCAL_SUPABASE_GATEWAY_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || "http://127.0.0.1:54321"));
  console.log("LOCAL_G_OAUTH_ID=" + JSON.stringify(process.env.GOOGLE_OAUTH_CLIENT_ID || ""));
  console.log("LOCAL_G_OAUTH_SECRET=" + JSON.stringify(process.env.GOOGLE_OAUTH_CLIENT_SECRET || ""));
  console.log("LOCAL_G_REDIRECT_OVERRIDE=" + JSON.stringify(process.env.GOOGLE_OAUTH_LOCAL_REDIRECT_URI || ""));
')"

PG_PORT="${PG_LOCAL_PORT:-$DB_PORT}"
PGDATA_DIR="${PGDATA_DIR:-/tmp/qg-pgdata}"
PGBIN_DIR="${PGBIN_DIR:-/tmp/qg-root/usr/lib/postgresql/17/bin}"

if tcp_listening "$PG_PORT" 127.0.0.1; then
  echo "[stack] PostgreSQL already listening on 127.0.0.1:$PG_PORT — reusing it."
elif [ -d "$PGDATA_DIR" ] && [ -x "$PGBIN_DIR/pg_ctl" ]; then
  echo "[stack] Starting PostgreSQL from $PGDATA_DIR on port $PG_PORT..."
  "$PGBIN_DIR/pg_ctl" -D "$PGDATA_DIR" -l "$RUNTIME_DIR/postgres.log" -o "-k /tmp -p $PG_PORT -c listen_addresses=127.0.0.1 -c dynamic_shared_memory_type=posix" -w start
else
  echo "ERROR: PostgreSQL is not listening on 127.0.0.1:$PG_PORT and no data directory found at $PGDATA_DIR." >&2
  echo "Start a PostgreSQL 17 instance (or Supabase CLI) and set SUPABASE_DB_URL in .env.local, then re-run." >&2
  exit 1
fi

echo "[stack] Applying migrations and seed idempotently (never drops databases)..."
bash scripts/bootstrap-local-db.sh

# PostgREST on 3333 (only auto-started for the local plain/Supabase test harness)
if tcp_listening 3333 127.0.0.1; then
  echo "[stack] PostgREST already listening on :3333 — reusing it."
elif [ -x "${PGRST_BIN:-/tmp/qg-bin/postgrest}" ] && [ -f "${PGRST_CONF_PATH:-/tmp/qg-postgrest.conf}" ]; then
  echo "[stack] Starting local PostgREST on :3333..."
  nohup "${PGRST_BIN:-/tmp/qg-bin/postgrest}" "${PGRST_CONF_PATH:-/tmp/qg-postgrest.conf}" > "$RUNTIME_DIR/postgrest.log" 2>&1 < /dev/null &
  sleep 1
fi

# GoTrue on 9999 (local test auth service, only if not already running)
if tcp_listening 9999 127.0.0.1; then
  echo "[stack] GoTrue auth already listening on :9999 — reusing it."
elif [ -x "${GOTRUE_BIN:-/tmp/qg-bin/auth}" ]; then
  echo "[stack] Starting local GoTrue on :9999..."
  JWT_DEFAULT="super-secret-jwt-token-with-at-least-32-characters-long"
  GOTRUE_LOCAL_JWT="${GOTRUE_JWT_SECRET_LOCAL:-$JWT_DEFAULT}"
  # Optional Google OAuth on local GoTrue (only enabled when Client ID AND Secret are set in .env.local / shell env).
  GOTRUE_GOOGLE_ARGS=()
  GOTRUE_ALLOW_LIST_ARGS=()
  if [ -n "${LOCAL_G_OAUTH_ID:-}" ] && [ -n "${LOCAL_G_OAUTH_SECRET:-}" ]; then
    DEFAULT_CB_ORIGIN="http://localhost:${APP_PORT}"
    if [ -n "${E2B_SANDBOX_ID:-}" ]; then DEFAULT_CB_ORIGIN="https://3000-${E2B_SANDBOX_ID}.e2b.app"; fi
    LOCAL_G_REDIRECT_URI="${LOCAL_G_REDIRECT_OVERRIDE:-${DEFAULT_CB_ORIGIN}/supabase/auth/v1/callback}"
    GOTRUE_GOOGLE_ARGS=(
      "GOTRUE_EXTERNAL_GOOGLE_ENABLED=true"
      "GOTRUE_EXTERNAL_GOOGLE_CLIENT_ID=${LOCAL_G_OAUTH_ID}"
      "GOTRUE_EXTERNAL_GOOGLE_SECRET=${LOCAL_G_OAUTH_SECRET}"
      "GOTRUE_EXTERNAL_GOOGLE_REDIRECT_URI=${LOCAL_G_REDIRECT_URI}"
    )
    PUBLIC_ORIGIN="http://localhost:${APP_PORT}"
    if [ -n "${E2B_SANDBOX_ID:-}" ]; then PUBLIC_ORIGIN="https://3000-${E2B_SANDBOX_ID}.e2b.app"; fi
    ALLOW_LIST="${PUBLIC_ORIGIN}/**,http://localhost:${APP_PORT}/**,http://127.0.0.1:${APP_PORT}/**"
    GOTRUE_EFFECTIVE_SITE_URL="${GOTRUE_SITE_URL_OVERRIDE:-$PUBLIC_ORIGIN}"
    # Default SITE_URL must be the public preview origin when running in the sandbox, never localhost on the user's PC.
    GOTRUE_ALLOW_LIST_ARGS=("URI_ALLOW_LIST=$ALLOW_LIST" "GOTRUE_URI_ALLOW_LIST=$ALLOW_LIST" "GOTRUE_MAILER_EXTERNAL_HOSTS=localhost,127.0.0.1,3000-${E2B_SANDBOX_ID:-localhost}")
    echo "[stack] Starting local GoTrue with Google OAuth enabled (site_url: $GOTRUE_EFFECTIVE_SITE_URL, callback: $LOCAL_G_REDIRECT_URI)..."
  else
    GOTRUE_EFFECTIVE_SITE_URL="${GOTRUE_SITE_URL:-http://localhost:${APP_PORT}}"
    echo "[stack] Starting local GoTrue (Google OAuth disabled — set GOOGLE_OAUTH_CLIENT_ID and GOOGLE_OAUTH_CLIENT_SECRET in .env.local to enable)..."
  fi
  nohup env \
    "${GOTRUE_GOOGLE_ARGS[@]}" \
    "${GOTRUE_ALLOW_LIST_ARGS[@]}" \
    DATABASE_URL="${AUTH_DATABASE_URL:-postgres://supabase_auth_admin:LocalAuthAdmin123!@127.0.0.1:${PG_PORT}/postgres?sslmode=disable&search_path=auth}" \
    GOTRUE_DB_DRIVER=postgres \
    GOTRUE_DB_NAMESPACE=auth \
    GOTRUE_DISABLE_SIGNUP=false \
    GOTRUE_EXTERNAL_ANONYMOUS_USERS_ENABLED=true \
    GOTRUE_EXTERNAL_EMAIL_ENABLED=true \
    GOTRUE_JWT_AUD=authenticated \
    GOTRUE_JWT_DEFAULT_GROUP_NAME=authenticated \
    GOTRUE_JWT_EXP=3600 \
    GOTRUE_JWT_SECRET="$GOTRUE_LOCAL_JWT" \
    GOTRUE_MAILER_AUTOCONFIRM=true \
    GOTRUE_MFA_TOTP_ENROLL_ENABLED=true \
    GOTRUE_MFA_TOTP_VERIFY_ENABLED=true \
    PORT=9999 \
    API_PORT=9999 \
    GOTRUE_PORT=9999 \
    GOTRUE_SITE_URL="$GOTRUE_EFFECTIVE_SITE_URL" \
    SITE_URL="$GOTRUE_EFFECTIVE_SITE_URL" \
    API_EXTERNAL_URL="http://127.0.0.1:9999" \
    JWT_AUD=authenticated \
    JWT_DEFAULT_GROUP_NAME=authenticated \
    JWT_EXP=3600 \
    JWT_SECRET="$GOTRUE_LOCAL_JWT" \
    "${GOTRUE_BIN:-/tmp/qg-bin/auth}" serve > "$RUNTIME_DIR/gotrue.log" 2>&1 < /dev/null &
  for _ in $(seq 1 30); do
    if tcp_listening 9999 127.0.0.1; then break; fi
    sleep 0.5
  done
fi

# Local test gateway bridging /auth/v1 -> GoTrue and /rest/v1 -> PostgREST
export GW_URL
if tcp_listening "${LOCAL_GATEWAY_PORT:-54321}" 127.0.0.1; then
  echo "[stack] Local Supabase gateway already listening on :${LOCAL_GATEWAY_PORT:-54321} — reusing it."
elif [ "$DB_HOST" = "127.0.0.1" ] || [ "$DB_HOST" = "localhost" ]; then
  echo "[stack] Starting local Supabase test gateway on :${LOCAL_GATEWAY_PORT:-54321}..."
  nohup env LOCAL_GATEWAY_PORT="${LOCAL_GATEWAY_PORT:-54321}" node scripts/local-supabase-gateway.mjs > "$RUNTIME_DIR/gateway.log" 2>&1 < /dev/null &
  sleep 1
fi

if [ "$SKIP_BUILD" -eq 0 ]; then
  if [ "$FORCE_BUILD" -eq 1 ] || [ ! -f ".next/BUILD_ID" ]; then
    # On <3GB RAM hosts (this sandbox has ~1.98GB RAM, 0 swap and RAM-backed /tmp), running a cold
    # non-cached tsc pass WHILE Turbopack is still in memory OOM-kills the typecheck child.
    # Warm Next's .next/cache/.tsbuildinfo standalone first (still runs FULL type checking), so
    # `next build`'s own TypeScript pass then verifies the build incrementally in ~400MB RSS.
    TOTAL_RAM_MB="$(node -e 'console.log(Math.round(require("node:os").totalmem() / 1048576))')"
    if [ "$TOTAL_RAM_MB" -lt 3072 ] && [ -f "tsconfig.json" ] && [ -f "node_modules/typescript/bin/tsc" ]; then
      echo "[stack] Low-memory host (${TOTAL_RAM_MB}MB): pre-warming full tsc cache at .next/cache/.tsbuildinfo..."
      mkdir -p .next/cache
      node node_modules/typescript/bin/tsc --project tsconfig.json --noEmit \
        --declarationMap false --emitDeclarationOnly false \
        --tsBuildInfoFile .next/cache/.tsbuildinfo
    fi
    echo "[stack] Running production Next.js build..."
    NODE_OPTIONS="--max-old-space-size=800" npm run build
  else
    echo "[stack] Existing .next/BUILD_ID found (use --build to rebuild) — skipping build."
  fi
fi

echo "[stack] Starting Next.js production server on http://0.0.0.0:${APP_PORT} (proxy preview compatible)..."
exec node node_modules/next/dist/bin/next start -H 0.0.0.0 -p "$APP_PORT"
