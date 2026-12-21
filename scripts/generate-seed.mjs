// Generates deterministic initial seed SQL from the shared starter catalog.
// Seed uses ON CONFLICT DO NOTHING for plans so running seed never overwrites prices edited by admins.
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const catalog = JSON.parse(fs.readFileSync(path.join(root, 'src/lib/catalog/catalog.json'), 'utf8'));

const sqlStr = (value) => `'${String(value ?? '').replaceAll("'", "''")}'`;
const json = (value) => `${sqlStr(JSON.stringify(value))}::jsonb`;

const lines = [
  '-- QueensGuard Resume AI — initial catalog and non-secret settings seed (no fake users, revenue, testimonials or transactions).',
  '-- Generated from src/lib/catalog/catalog.json. Safe to run repeatedly: ON CONFLICT DO NOTHING preserves admin edits.',
  '',
  'INSERT INTO public.resume_templates (id, slug, name, class, layout, tier, tagline, description, best_for, config, is_mvp, sort_order, active) VALUES',
];

lines.push(
  catalog.templates.map((t) => `(${sqlStr(t.id)}::uuid, ${sqlStr(t.slug)}, ${sqlStr(t.name)}, ${sqlStr(t.class)}, ${sqlStr(t.layout)}, ${sqlStr(t.tier)}, ${sqlStr(t.tagline)}, ${sqlStr(t.description)}, ARRAY[${t.bestFor.map(sqlStr).join(', ')}]::text[], ${json(t.config)}, ${t.isMvp}, ${t.sortOrder}, ${t.active})`).join(',\n') + '\nON CONFLICT (id) DO NOTHING;\n',
);

lines.push('INSERT INTO public.plans (id, code, name, kind, price_paise, currency, billing_interval, interval_count, duration_days, description, features, entitlements, highlight, razorpay_plan_id, allow_fixed_term_pass, sort_order, active) VALUES');
lines.push(
  catalog.plans.map((p) => `(${sqlStr(p.id)}::uuid, ${sqlStr(p.code)}, ${sqlStr(p.name)}, ${sqlStr(p.kind)}, ${p.price_paise}, ${sqlStr(p.currency)}, ${p.billing_interval ? sqlStr(p.billing_interval) : 'NULL'}, ${p.interval_count}, ${p.duration_days ?? 'NULL'}, ${sqlStr(p.description)}, ${json(p.features)}, ${json(p.entitlements)}, ${p.highlight}, ${p.razorpay_plan_id ? sqlStr(p.razorpay_plan_id) : 'NULL'}, ${p.allow_fixed_term_pass}, ${p.sort_order}, ${p.active})`).join(',\n') + '\nON CONFLICT (code) DO NOTHING;\n',
);

const settings = [
  {
    key: 'billing',
    is_public: false,
    description: 'Invoice, GST and minimum payable settings. Confirm tax registration and legal seller address with a CA before live charges.',
    value: {
      gstRegistered: false,
      gstRatePercent: 18,
      taxInclusive: true,
      minimumPayablePaise: 4900,
      seller: {
        legalName: 'QueensGuard.tech',
        website: 'https://resume.queensguard.tech',
        address: '',
        gstin: '',
      },
    },
  },
  {
    key: 'ai_runtime',
    is_public: false,
    description: 'Daily AI spend cap (in paise), alert threshold, task credit costs and monthly subscription credit allowances.',
    value: {
      dailySpendCapPaise: 5000,
      alertRatio: 0.7,
      promptVersion: '2026-12-21.1',
      taskCosts: {
        chat_collect: { pool: 'light', amount: 1 },
        summary: { pool: 'light', amount: 1 },
        bullets: { pool: 'light', amount: 1 },
        grammar: { pool: 'light', amount: 1 },
        rewrite: { pool: 'light', amount: 2 },
        skills: { pool: 'light', amount: 1 },
        extract_import: { pool: 'light', amount: 5 },
        cover_letter: { pool: 'light', amount: 5 },
        jd_tailor: { pool: 'deep', amount: 1 },
        ats_deep: { pool: 'deep', amount: 1 },
        jd_analysis: { pool: 'light', amount: 2 },
        interview_prep: { pool: 'light', amount: 2 },
        linkedin: { pool: 'light', amount: 2 },
        translate: { pool: 'light', amount: 3 },
        bio: { pool: 'light', amount: 1 },
        job_email: { pool: 'light', amount: 1 },
        resignation_letter: { pool: 'light', amount: 1 },
        salary_negotiation: { pool: 'light', amount: 2 },
        portfolio: { pool: 'light', amount: 2 },
      },
    },
  },
  {
    key: 'ai_models',
    is_public: false,
    description: 'Model IDs by provider and tier; environment variables override these values.',
    value: {
      gemini: { light: 'gemini-3.1-flash-lite', deep: 'gemini-3.8-flash' },
      openai: { light: 'gpt-4o-mini', deep: 'gpt-4o' },
      anthropic: { light: 'claude-3-5-haiku-latest', deep: 'claude-sonnet-4-5' },
    },
  },
  {
    key: 'admin_mfa_required',
    is_public: false,
    description: 'Require AAL2 MFA for admin pages and write APIs. Defaults to true even if row is missing.',
    value: true,
  },
  {
    key: 'public_business',
    is_public: true,
    description: 'Public operator and grievance/contact details shown on policy and contact pages. Set postalAddress before launch.',
    value: {
      operator: 'QueensGuard.tech',
      productName: 'QueensGuard Resume AI',
      launchDomain: 'resume.queensguard.tech',
      supportEmail: 'support@queensguard.tech',
      grievanceEmail: 'grievance@queensguard.tech',
      postalAddress: '',
      minimumAge: 18,
      gstRegistered: false,
    },
  },
];
lines.push('INSERT INTO public.app_settings (key, value, is_public, description) VALUES');
lines.push(settings.map((s) => `(${sqlStr(s.key)}, ${json(s.value)}, ${s.is_public}, ${sqlStr(s.description)})`).join(',\n') + '\nON CONFLICT (key) DO NOTHING;\n');

const flags = [
  ['payments_enabled', true, 'Allow customers to start new paid checkouts (fulfilling already verified payments never stops).'],
  ['ai_enabled', true, 'Allow new external AI requests when provider keys and consents are present.'],
  ['subscriptions_autopay_enabled', true, 'Allow recurring Razorpay AutoPay subscriptions where a Razorpay plan ID is configured; otherwise offer transparent non-renewing passes.'],
  ['referrals_enabled', true, 'Enable referral links and automatic post-refund-window credit rewards.'],
  ['public_free_tools_enabled', true, 'Allow rate-limited public ATS checker and guided cover letter starter tools.'],
];
lines.push('INSERT INTO public.feature_flags (key, enabled, description) VALUES');
lines.push(flags.map(([k, v, d]) => `(${sqlStr(k)}, ${v}, ${sqlStr(d)})`).join(',\n') + '\nON CONFLICT (key) DO NOTHING;\n');
lines.push("\nNOTIFY pgrst, 'reload schema';\n");

fs.writeFileSync(path.join(root, 'supabase/seed.sql'), lines.join('\n'), 'utf8');
console.log('Generated supabase/seed.sql from catalog.json');
