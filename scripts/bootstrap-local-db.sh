#!/usr/bin/env bash
# Bootstraps a local PostgreSQL database with QueensGuard Resume AI migrations (01..latest) and supabase/seed.sql.
# Usage:
#   npm run db:bootstrap                 # uses SUPABASE_DB_URL / DATABASE_URL / PG* from env or .env.local
#   npm run db:bootstrap -- --no-seed    # apply migrations only
#   SUPABASE_DB_URL=postgres://postgres:pw@127.0.0.1:55432/my_fresh_db npm run db:bootstrap
# Safe to re-run: already-recorded versions in supabase_migrations.schema_migrations are skipped,
# and supabase/seed.sql uses ON CONFLICT DO NOTHING so admin-edited prices are never overwritten.
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

RUN_SEED=1
for arg in "$@"; do
  case "$arg" in
    --no-seed) RUN_SEED=0 ;;
    *) echo "Unknown argument: $arg (supported: --no-seed)" >&2; exit 2 ;;
  esac
done

PSQL_BIN="${PSQL_BIN:-$(command -v psql || true)}"
if [ -z "$PSQL_BIN" ]; then
  echo "ERROR: 'psql' client was not found in PATH. Install PostgreSQL 17 client tools or set PSQL_BIN." >&2
  exit 1
fi

mapfile -t PG_INFO < <(node --input-type=module -e '
  import { loadLocalEnv, pgConnectionConfig } from "./scripts/lib/load-env.mjs";
  loadLocalEnv(process.cwd());
  const c = pgConnectionConfig(process.env);
  console.log(c.host);
  console.log(String(c.port));
  console.log(c.user);
  console.log(c.database);
  console.log(c.password || "");
')

PG_HOST="${PG_INFO[0]}"
PG_PORT="${PG_INFO[1]}"
PG_USER="${PG_INFO[2]}"
PG_DB="${PG_INFO[3]}"
export PGPASSWORD="${PG_INFO[4]}"

PSQL_CONN=("$PSQL_BIN" -X -h "$PG_HOST" -p "$PG_PORT" -U "$PG_USER" -d "$PG_DB" -v ON_ERROR_STOP=1)

echo "Bootstrapping database '$PG_DB' on $PG_HOST:$PG_PORT (no databases are dropped)..."

# Plain PostgreSQL has no Supabase Auth / Storage schemas or roles; only apply test prelude there.
IS_PLAIN=$("${PSQL_CONN[@]}" -Atc "SELECT CASE WHEN to_regclass('auth.users') IS NOT NULL AND EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN 'supabase' ELSE 'plain' END;")
if [ "$IS_PLAIN" = "plain" ]; then
  echo "Plain PostgreSQL detected (no auth.users / anon role): applying plain-PG test prelude."
  "${PSQL_CONN[@]}" -q -f supabase/tests/prelude-plain-pg.sql
else
  echo "Supabase-compatible auth/storage schema detected: using existing auth & storage schema."
fi

"${PSQL_CONN[@]}" -q -c "
CREATE SCHEMA IF NOT EXISTS supabase_migrations;
CREATE TABLE IF NOT EXISTS supabase_migrations.schema_migrations (
  version text PRIMARY KEY,
  statements text[],
  name text
);
"

APPLIED=0
SKIPPED=0
shopt -s nullglob
for FILE in supabase/migrations/*.sql; do
  BASE="$(basename "$FILE" .sql)"
  VERSION="${BASE%%_*}"
  if [[ ! "$VERSION" =~ ^[0-9]{14}$ ]]; then
    echo "Skipping non-14-digit migration filename: $BASE" >&2
    continue
  fi
  EXISTS=$("${PSQL_CONN[@]}" -Atc "SELECT 1 FROM supabase_migrations.schema_migrations WHERE version = '$VERSION' LIMIT 1")
  if [ "$EXISTS" = "1" ]; then
    SKIPPED=$((SKIPPED + 1))
    continue
  fi
  echo "Applying $BASE ..."
  "${PSQL_CONN[@]}" -q --single-transaction -f "$FILE"
  NAME_SQL="${BASE//\'/\'\'}"
  "${PSQL_CONN[@]}" -q -c "INSERT INTO supabase_migrations.schema_migrations (version, name) VALUES ('$VERSION', '$NAME_SQL') ON CONFLICT (version) DO NOTHING;"
  APPLIED=$((APPLIED + 1))
done

if [ "$RUN_SEED" = "1" ]; then
  echo "Applying supabase/seed.sql (idempotent ON CONFLICT DO NOTHING)..."
  "${PSQL_CONN[@]}" -q --single-transaction -f supabase/seed.sql
fi

echo "Done: $APPLIED migration(s) applied, $SKIPPED already recorded as applied."
"${PSQL_CONN[@]}" -Atc "SELECT 'Active plan: ' || code || ' (price_paise=' || price_paise || ')' FROM public.plans WHERE active = true ORDER BY sort_order;"
echo "Active templates count: $("${PSQL_CONN[@]}" -Atc "SELECT count(*) FROM public.resume_templates WHERE active = true;")"
