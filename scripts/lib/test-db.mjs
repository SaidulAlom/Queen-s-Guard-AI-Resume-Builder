// Shared harness for isolated PostgreSQL integration tests (RLS and exports/billing SQL tests).
// Always creates a BRAND-NEW temporary database on the local cluster, applies prelude + migrations + seed,
// and drops only that temporary database in `closeAndDrop()`. Never touches or wipes your dev database data.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import pg from 'pg';
import { loadLocalEnv, pgConnectionConfig } from './load-env.mjs';

export function resolveClusterConnection(root = process.cwd()) {
  loadLocalEnv(root);
  const explicitUrl = process.env.TEST_DATABASE_URL || process.env.SUPABASE_DB_URL || process.env.DATABASE_URL || '';
  if (explicitUrl) {
    try {
      const u = new URL(explicitUrl);
      return {
        host: u.hostname || '127.0.0.1',
        port: Number(u.port || 5432),
        user: decodeURIComponent(u.username || 'postgres'),
        password: decodeURIComponent(u.password || ''),
        maintenanceDatabase: decodeURIComponent((u.pathname || '/postgres').slice(1)) || 'postgres',
      };
    } catch {
      // Fall through to pgConnectionConfig() which handles individual PG* variables.
    }
  }
  const cfg = pgConnectionConfig(process.env);
  return {
    host: cfg.host,
    port: cfg.port,
    user: cfg.user,
    password: cfg.password,
    maintenanceDatabase: cfg.database || 'postgres',
  };
}

export function listMigrationFiles(root = process.cwd()) {
  const dir = path.join(root, 'supabase/migrations');
  return fs.readdirSync(dir)
    .filter((f) => /^\d{14}_[a-z0-9_]+\.sql$/.test(f))
    .sort()
    .map((f) => path.join(dir, f));
}

export async function applyMigrationsToClient(client, root = process.cwd()) {
  const files = listMigrationFiles(root);
  for (const file of files) {
    const sql = fs.readFileSync(file, 'utf8');
    await client.query('BEGIN');
    try {
      await client.query(sql);
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw new Error(`Migration ${path.basename(file)} failed: ${err.message}`);
    }
  }
  const seedSql = fs.readFileSync(path.join(root, 'supabase/seed.sql'), 'utf8');
  await client.query(seedSql);
  return files.map((f) => path.basename(f));
}

export async function createIsolatedTestDatabase(prefix = 'qg_test', root = process.cwd()) {
  const cfg = resolveClusterConnection(root);
  const dbName = `${prefix}_${crypto.randomBytes(4).toString('hex')}`.replace(/[^a-z0-9_]/g, '_');
  const baseCfg = { ...cfg, connectionTimeoutMillis: 15000 };

  const maintClient = new pg.Client({ ...baseCfg, database: cfg.maintenanceDatabase });
  await maintClient.connect();

  const openClients = [];
  let adminClient = null;
  let roleClient = null;

  async function closeAndDrop() {
    for (const c of openClients) {
      try { await c.end(); } catch { /* already closed */ }
    }
    try {
      await maintClient.query(`DROP DATABASE IF EXISTS "${dbName}" WITH (FORCE)`);
    } finally {
      try { await maintClient.end(); } catch { /* ignore */ }
    }
  }

  try {
    await maintClient.query(`CREATE DATABASE "${dbName}"`);

    adminClient = new pg.Client({ ...baseCfg, database: dbName });
    openClients.push(adminClient);
    await adminClient.connect();
    await adminClient.query("SET statement_timeout = '60000'");

    // Plain PostgreSQL prelude only when auth.users is not already provisioned by GoTrue/Supabase.
    const authCheck = await adminClient.query("SELECT to_regclass('auth.users') IS NOT NULL AS has_auth_users");
    if (!authCheck.rows[0]?.has_auth_users) {
      const preludeSql = fs.readFileSync(path.join(root, 'supabase/tests/prelude-plain-pg.sql'), 'utf8');
      await adminClient.query(preludeSql);
    }

    const appliedFiles = await applyMigrationsToClient(adminClient, root);

    roleClient = new pg.Client({ ...baseCfg, database: dbName });
    openClients.push(roleClient);
    await roleClient.connect();
    await roleClient.query("SET statement_timeout = '20000'");

    return {
      dbName,
      appliedFiles,
      db: adminClient,
      roleClient,
      async withRole(roleName, jwt = {}, fn) {
        if (roleName !== 'anon' && roleName !== 'authenticated') {
          throw new Error(`withRole only allows plain non-superuser roles 'anon' or 'authenticated' (got ${roleName}).`);
        }
        const c = roleClient;
        await c.query('BEGIN');
        try {
          await c.query(roleName === 'anon' ? 'SET LOCAL ROLE anon' : 'SET LOCAL ROLE authenticated');
          const claims = { role: roleName };
          if (jwt.sub) claims.sub = jwt.sub;
          if (jwt.aal) claims.aal = jwt.aal;
          await c.query("SELECT set_config('request.jwt.claim.role', $1, true)", [roleName]);
          if (jwt.sub) {
            await c.query("SELECT set_config('request.jwt.claim.sub', $1, true)", [String(jwt.sub)]);
          } else {
            await c.query("SELECT set_config('request.jwt.claim.sub', '', true)", []);
          }
          if (jwt.aal) await c.query("SELECT set_config('request.jwt.claim.aal', $1, true)", [String(jwt.aal)]);
          await c.query("SELECT set_config('request.jwt.claims', $1, true)", [JSON.stringify(claims)]);
          const out = await fn(c);
          await c.query('ROLLBACK');
          return out;
        } catch (err) {
          await c.query('ROLLBACK').catch(() => undefined);
          throw err;
        }
      },
      async asServiceRole(jwt, fn) {
        const c = roleClient;
        await c.query('BEGIN');
        try {
          await c.query('SET LOCAL ROLE service_role');
          await c.query("SELECT set_config('request.jwt.claim.role', 'service_role', true)");
          if (jwt?.sub) await c.query("SELECT set_config('request.jwt.claim.sub', $1, true)", [jwt.sub]);
          await c.query("SELECT set_config('request.jwt.claims', $1, true)", [JSON.stringify({ role: 'service_role', ...(jwt?.sub ? { sub: jwt.sub } : {}) })]);
          const out = await fn(c);
          await c.query('ROLLBACK');
          return out;
        } catch (err) {
          await c.query('ROLLBACK').catch(() => undefined);
          throw err;
        }
      },
      closeAndDrop,
    };
  } catch (err) {
    await closeAndDrop().catch(() => undefined);
    throw err;
  }
}

export async function expectFailure(fn, match) {
  let threw = false;
  try {
    await fn();
  } catch (err) {
    threw = true;
    const msg = `${err.code || ''} ${err.message || ''}`;
    if (match && !new RegExp(match).test(msg)) {
      throw new Error(`Expected error matching /${match}/ but got: ${msg}`);
    }
  }
  if (!threw) throw new Error('Expected operation to fail, but it succeeded unexpectedly.');
}
