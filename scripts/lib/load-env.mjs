import fs from 'node:fs';
import path from 'node:path';

export function loadLocalEnv(root = process.cwd()) {
  const file = path.join(root, '.env.local');
  if (fs.existsSync(file)) {
    for (const rawLine of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith('#')) continue;
      const eq = line.indexOf('=');
      if (eq < 1) continue;
      const key = line.slice(0, eq).trim();
      let val = line.slice(eq + 1).trim();
      if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
        val = val.slice(1, -1);
      }
      if (!(key in process.env)) process.env[key] = val;
    }
  }
  return process.env;
}

export function pgConnectionConfig(env = process.env) {
  const raw = env.SUPABASE_DB_URL || env.DATABASE_URL || env.POSTGRES_URL || '';
  if (raw) {
    try {
      const u = new URL(raw);
      return {
        host: u.hostname || '127.0.0.1',
        port: Number(u.port || 5432),
        database: (u.pathname || '/postgres').slice(1) || 'postgres',
        user: decodeURIComponent(u.username || 'postgres'),
        password: decodeURIComponent(u.password || ''),
      };
    } catch {
      // fall back to individual settings below
    }
  }
  return {
    host: env.PGHOST || '127.0.0.1',
    port: Number(env.PGPORT || 55432),
    database: env.PGDATABASE || 'postgres',
    user: env.PGUSER || 'postgres',
    password: env.PGPASSWORD || '',
  };
}
