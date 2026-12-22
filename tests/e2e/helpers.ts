import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { Client, type QueryResultRow } from 'pg';
import type { Page } from '@playwright/test';

const trackedUserIds = new Set<string>();
const trackedEventIds = new Set<string>();

interface LocalConfig {
  gateway: string;
  serviceKey: string;
  dbUrl: string;
  storageSecret: string;
}

let cachedConfig: LocalConfig | null = null;

function cfg(): LocalConfig {
  if (cachedConfig) return cachedConfig;
  const file = path.join(process.cwd(), '.env.local');
  const fromFile: Record<string, string> = {};
  if (fs.existsSync(file)) {
    for (const raw of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
      const line = raw.trim();
      if (!line || line.startsWith('#')) continue;
      const eq = line.indexOf('=');
      if (eq < 1) continue;
      fromFile[line.slice(0, eq).trim()] = line.slice(eq + 1).trim();
    }
  }
  cachedConfig = {
    gateway: process.env.E2E_SUPABASE_GATEWAY || fromFile.LOCAL_SUPABASE_GATEWAY_URL || fromFile.NEXT_PUBLIC_SUPABASE_URL || 'http://127.0.0.1:54321',
    serviceKey: process.env.SUPABASE_SERVICE_ROLE_KEY || fromFile.SUPABASE_SERVICE_ROLE_KEY || '',
    dbUrl: process.env.SUPABASE_DB_URL || fromFile.SUPABASE_DB_URL || 'postgres://postgres:LocalOnlyDbPass123!@127.0.0.1:55432/postgres',
    storageSecret: process.env.LOCAL_STORAGE_SIGNING_SECRET || fromFile.LOCAL_STORAGE_SIGNING_SECRET || 'local-dev-only-storage-secret-change-me',
  };
  return cachedConfig;
}

export function randomIp(): string {
  const b = () => crypto.randomInt(1, 254);
  return `203.0.${b()}.${b()}`;
}

export async function pgQuery<T extends QueryResultRow = QueryResultRow>(sql: string, params: unknown[] = []): Promise<T[]> {
  const client = new Client({ connectionString: cfg().dbUrl });
  await client.connect();
  try {
    const res = await client.query<T>(sql, params);
    return res.rows;
  } finally {
    await client.end();
  }
}

export async function clearBrowserToolRateLimits(scope: 'ats' | 'cl' | 'guest' = 'ats'): Promise<void> {
  const prefix = scope === 'ats' ? 'public_ats_1day:%' : scope === 'cl' ? 'public_cl_1day:%' : 'guest-ip:%';
  await pgQuery('DELETE FROM public.rate_limits WHERE key_hash LIKE $1', [prefix]);
}

export function trackUser(userId: string): string {
  trackedUserIds.add(userId);
  return userId;
}

export async function createVerifiedUser(opts: { fullName?: string; email?: string; password?: string } = {}): Promise<{ id: string; email: string; password: string }> {
  const stamp = `${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
  const email = opts.email || `e2e-${stamp}@example.test`;
  const password = opts.password || 'E2eLocalPass!2026';
  const res = await fetch(`${cfg().gateway}/auth/v1/admin/users`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      apikey: cfg().serviceKey,
      Authorization: `Bearer ${cfg().serviceKey}`,
    },
    body: JSON.stringify({
      email,
      password,
      email_confirm: true,
      user_metadata: { full_name: opts.fullName || 'E2E Verified Tester', age_confirmed: true },
    }),
  });
  const text = await res.text();
  let body: Record<string, unknown> = {};
  try { body = JSON.parse(text) as Record<string, unknown>; } catch { /* non-JSON error */ }
  const userObj = body.user as { id?: unknown } | undefined;
  const id = typeof body.id === 'string' ? body.id : typeof userObj?.id === 'string' ? userObj.id : null;
  if (!res.ok || !id) {
    throw new Error(`Failed to create E2E verified user (${res.status}): ${text.slice(0, 300)}`);
  }
  trackUser(id);
  return { id, email, password };
}

export async function cleanupTrackedUsers(): Promise<void> {
  const ids = [...trackedUserIds];
  const eventIds = [...trackedEventIds];
  trackedUserIds.clear();
  trackedEventIds.clear();

  if (ids.length > 0 || eventIds.length > 0) {
    const client = new Client({ connectionString: cfg().dbUrl });
    try {
      await client.connect();
      if (ids.length > 0) {
        const statements: Array<[string, unknown[]]> = [
          ['DELETE FROM public.refunds WHERE payment_id IN (SELECT id FROM public.payments WHERE user_id = ANY($1::uuid[]))', [ids]],
          ['DELETE FROM public.invoices WHERE user_id = ANY($1::uuid[])', [ids]],
          ['DELETE FROM public.payment_events WHERE razorpay_order_id IN (SELECT razorpay_order_id FROM public.orders WHERE user_id = ANY($1::uuid[]))', [ids]],
          ['DELETE FROM public.payments WHERE user_id = ANY($1::uuid[])', [ids]],
          ['DELETE FROM public.support_tickets WHERE user_id = ANY($1::uuid[])', [ids]],
          ['DELETE FROM public.jobs WHERE payload->>\'userId\' = ANY($1::text[])', [ids]],
          ['DELETE FROM public.resumes WHERE user_id = ANY($1::uuid[])', [ids]],
        ];
        for (const [sql, params] of statements) {
          await client.query(sql, params).catch(() => undefined);
        }
      }
      if (eventIds.length > 0) {
        await client.query('DELETE FROM public.payment_events WHERE event_id = ANY($1::text[])', [eventIds]).catch(() => undefined);
      }
    } catch {
      // Teardown continues to GoTrue admin deletes below.
    } finally {
      await client.end().catch(() => undefined);
    }
  }

  for (const id of ids) {
    await fetch(`${cfg().gateway}/auth/v1/admin/users/${id}`, {
      method: 'DELETE',
      headers: { apikey: cfg().serviceKey, Authorization: `Bearer ${cfg().serviceKey}` },
    }).catch(() => undefined);
  }
}

export async function loginViaUi(page: Page, email: string, password: string, nextPath = '/app'): Promise<void> {
  await page.goto(`/login?next=${encodeURIComponent(nextPath)}`);
  await page.locator('#login-email').fill(email);
  await page.locator('#login-password').fill(password);
  await page.getByRole('button', { name: /^\s*Sign in\s*$/ }).click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 30_000 });
}

export async function browserApi<T = Record<string, unknown>>(
  page: Page,
  urlPath: string,
  init: { method?: string; body?: unknown; headers?: Record<string, string> } = {},
): Promise<{ status: number; data: T }> {
  return page.evaluate(
    async ({ urlPath: p, method, body, headers }) => {
      const isObjBody = body !== undefined && body !== null && typeof body === 'object';
      return fetch(p, {
        method,
        headers: {
          ...(isObjBody ? { 'content-type': 'application/json' } : {}),
          ...(headers || {}),
        },
        ...(body !== undefined ? { body: isObjBody ? JSON.stringify(body) : String(body) } : {}),
      }).then(async (res) => {
        const ct = res.headers.get('content-type') || '';
        const data = ct.includes('json') ? await res.json() : { text: await res.text() };
        return { status: res.status, data };
      });
    },
    { urlPath, method: init.method || 'POST', body: init.body, headers: init.headers },
  ) as Promise<{ status: number; data: T }>;
}

export async function patchResumeContent(page: Page, resumeId: string, content = sampleContent()): Promise<void> {
  const got = await browserApi<{ resume?: { version?: number; design?: Record<string, unknown> } }>(page, `/api/resumes/${resumeId}`, { method: 'GET' });
  const version = got.data.resume?.version ?? 1;
  const design = got.data.resume?.design;
  const res = await browserApi<{ error?: { message?: string } }>(page, `/api/resumes/${resumeId}`, {
    method: 'PATCH',
    body: { content, ...(design ? { design } : {}), version },
  });
  if (res.status >= 400) throw new Error(`PATCH resume failed (${res.status}): ${JSON.stringify(res.data)}`);
}

export interface AccountStatus {
  user?: { id: string; email: string | null; emailVerified: boolean; isAnonymous: boolean; name?: string };
  entitlements?: { premiumPdf: boolean; docxDownload: boolean; premiumTemplates: boolean; tailoring: boolean; coverLetter: boolean };
  credits?: { light: number; deep: number };
  resumeCount?: number;
}

export function sampleContent() {
  return {
    personal: {
      fullName: 'Aarav Kalita',
      headline: 'Operations and Data Associate',
      email: 'aarav.kalita@example.com',
      phone: '+919876543210',
      location: 'Guwahati, Assam',
      website: '',
      linkedin: '',
      github: '',
    },
    summary: 'Detail-oriented operations associate with three years of experience coordinating inventory, vendor records and weekly reporting using Excel and SQL.',
    experience: [
      {
        id: 'exp-e2e-1',
        role: 'Operations Executive',
        company: 'Brahmaputra Traders',
        location: 'Guwahati',
        startDate: '2023-01-01',
        endDate: '2025-12-01',
        current: false,
        bullets: [
          'Built weekly stock reconciliation sheets in Excel covering 240 SKUs across two warehouses',
          'Reduced invoice mismatches by 30% by introducing daily checklist reviews with accounts team',
          'Coordinated dispatch schedules with 6 delivery partners and tracked monthly turnaround times',
        ],
      },
    ],
    education: [
      {
        id: 'edu-e2e-1',
        degree: 'B.Com',
        institution: 'Cotton University',
        fieldOfStudy: 'Commerce',
        location: 'Guwahati',
        startDate: '2019-08-01',
        endDate: '2022-05-01',
        grade: '7.6 CGPA',
        bullets: [],
      },
    ],
    technicalSkills: ['Excel', 'SQL', 'Tally', 'Power BI'],
    softSkills: ['Coordination'],
    projects: [],
    certifications: [],
    internships: [],
    achievements: [],
    languages: [],
    publications: [],
    volunteer: [],
    customSections: [],
    sectionOrder: ['summary', 'experience', 'education', 'projects', 'internships', 'technicalSkills', 'softSkills', 'certifications', 'achievements', 'languages', 'publications', 'volunteer'],
    hiddenSections: [],
  };
}

export const PUBLIC_ATS_TEXT = [
  'Aarav Kalita is an operations associate based in Guwahati Assam with three years of hands-on experience in inventory control, vendor management and data reporting.',
  'Worked with Microsoft Excel pivot tables, SQL queries, Tally ERP and Power BI dashboards to reconcile 240 SKUs weekly and reduced billing mismatches by 30 percent.',
  'Graduated with B.Com in Commerce from Cotton University in 2022 and coordinated supply chain logistics with six transport partners across Assam and North East India.',
  'Skilled in stakeholder communication, process documentation, inventory audits, purchase orders, GST invoice reconciliation and cross-functional team collaboration.',
].join(' ');

export const PUBLIC_JD_TEXT = [
  'We are hiring an Operations Analyst in Guwahati with strong Excel, SQL and Power BI skills.',
  'Responsibilities include inventory reconciliation, vendor coordination, KPI dashboards, data analysis and weekly operations reporting.',
  'Candidates with B.Com or BBA degree, supply chain knowledge, attention to detail and stakeholder communication are preferred.',
].join(' ');

function decodeBase32(base32: string): Buffer {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  const clean = base32.toUpperCase().replace(/[^A-Z2-7]/g, '');
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (const ch of clean) {
    value = (value << 5) | alphabet.indexOf(ch);
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

export function totpCode(secret: string, forMs = Date.now()): string {
  const key = decodeBase32(secret);
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(forMs / 1000 / 30)));
  const hmac = crypto.createHmac('sha1', key).update(counter).digest();
  const offset = (hmac[hmac.length - 1] ?? 0) & 0x0f;
  const b = (idx: number) => hmac[idx] ?? 0;
  const code = ((b(offset) & 0x7f) << 24) | (b(offset + 1) << 16) | (b(offset + 2) << 8) | b(offset + 3);
  return String(code % 1_000_000).padStart(6, '0');
}

export async function freshTotpCode(secret: string): Promise<string> {
  const now = Date.now();
  const remainingMs = 30_000 - (now % 30_000);
  if (remainingMs < 8_000) {
    await new Promise((resolve) => setTimeout(resolve, remainingMs + 350));
  }
  return totpCode(secret);
}

export function simulatorWebhookSecret(): string {
  return crypto.createHmac('sha256', cfg().storageSecret).update('qg-local-simulator-webhook-secret-v1', 'utf8').digest('hex');
}

export async function sendSimCapturedWebhook(baseURL: string, rzpOrderId: string, amountPaise: number, currency = 'INR'): Promise<{ status: number; data: Record<string, unknown>; payRzpId: string; eventId: string }> {
  const payRzpId = `pay_SIM_${crypto.randomBytes(10).toString('hex')}`;
  const eventId = `evt_sim_e2e_${crypto.randomBytes(8).toString('hex')}`;
  trackedEventIds.add(eventId);
  const raw = JSON.stringify({
    test_simulator: true,
    event: 'payment.captured',
    created_at: Math.floor(Date.now() / 1000),
    payload: {
      payment: {
        entity: {
          id: payRzpId,
          entity: 'payment',
          amount: amountPaise,
          currency,
          status: 'captured',
          order_id: rzpOrderId,
          method: 'upi',
          is_test: true,
          created_at: Math.floor(Date.now() / 1000),
        },
      },
    },
  });
  const sig = crypto.createHmac('sha256', simulatorWebhookSecret()).update(raw, 'utf8').digest('hex');
  const res = await fetch(`${baseURL}/api/webhooks/razorpay`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-razorpay-signature': sig,
      'x-razorpay-event-id': eventId,
    },
    body: raw,
  });
  const bodyText = await res.text();
  let data: Record<string, unknown> = {};
  try { data = JSON.parse(bodyText) as Record<string, unknown>; } catch { data = { raw: bodyText }; }
  return { status: res.status, data, payRzpId, eventId };
}

interface AxeViolationLite {
  id: string;
  impact: string | null;
  help: string;
  targets: string[];
}

export async function runAxeViolations(page: Page, selector?: string): Promise<AxeViolationLite[]> {
  const axePath = path.join(process.cwd(), 'node_modules', 'axe-core', 'axe.min.js');
  const axeSource = fs.readFileSync(axePath, 'utf8');
  await page.addScriptTag({ content: axeSource });
  return page.evaluate(async (rootSelector) => {
    const w = window as unknown as {
      axe: {
        run: (
          ctx: Document | HTMLElement,
          opts: Record<string, unknown>,
        ) => Promise<{
          violations: Array<{
            id: string;
            impact: string | null;
            help: string;
            nodes: Array<{ target: Array<string | string[]> }>;
          }>;
        }>;
      };
    };
    const ctx: Document | HTMLElement = rootSelector ? (document.querySelector(rootSelector) as HTMLElement) || document : document;
    const result = await w.axe.run(ctx, {
      runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] },
    });
    return result.violations.map((v) => ({
      id: v.id,
      impact: v.impact,
      help: v.help,
      targets: v.nodes.slice(0, 4).map((n) => n.target.map((t) => (Array.isArray(t) ? t.join(' ') : t)).join(' ')),
    }));
  }, selector);
}
