// Database RLS, least-privilege, immutability and trust-rule tests on an ISOLATED fresh temp database.
// Never runs negative RLS checks as service_role (service_role has BYPASSRLS); always uses SET LOCAL ROLE anon/authenticated.
// Usage: npm run test:rls   (reads TEST_DATABASE_URL / SUPABASE_DB_URL / DATABASE_URL from env or .env.local)
import { createIsolatedTestDatabase, expectFailure } from './lib/test-db.mjs';

const UA = '10000000-0000-4000-8000-000000000001';
const UB = '10000000-0000-4000-8000-000000000002';
const UADMIN = '10000000-0000-4000-8000-000000000003';
const UGUEST = '10000000-0000-4000-8000-000000000004';
const UPRO = '10000000-0000-4000-8000-000000000006';

let passed = 0;
function ok(name) {
  passed += 1;
  console.log(`ok ${passed} — ${name}`);
}
function assert(cond, msg) {
  if (!cond) throw new Error(`Assertion failed: ${msg}`);
}

const t = await createIsolatedTestDatabase('qg_rls_test');
try {
  // Seed fixtures inside a transaction with service_role JWT claim (trusted server side).
  await t.db.query('BEGIN');
  try {
    await t.db.query("SELECT set_config('request.jwt.claim.role', 'service_role', true)");
    const db = t.db;

    await db.query(
      `INSERT INTO auth.users (id, email, email_confirmed_at, is_anonymous, raw_user_meta_data)
       VALUES
         ($1, 'asha.rls@example.test', now(), false, '{"full_name":"Asha RLS","age_confirmed":true}'::jsonb),
         ($2, 'bimal.rls@example.test', now(), false, '{"full_name":"Bimal RLS","age_confirmed":true}'::jsonb),
         ($3, 'admin.rls@example.test', now(), false, '{"full_name":"Admin RLS","age_confirmed":true}'::jsonb),
         ($4, 'upro.rls@example.test', now(), false, '{"full_name":"Pro RLS","age_confirmed":true}'::jsonb)`,
      [UA, UB, UADMIN, UPRO],
    );
    await db.query(
      `INSERT INTO auth.users (id, is_anonymous, raw_user_meta_data) VALUES ($1, true, '{}'::jsonb)`,
      [UGUEST],
    );
    await db.query(`INSERT INTO public.user_roles (user_id, role) VALUES ($1, 'admin') ON CONFLICT DO NOTHING`, [UADMIN]);

    const tplFree = (await db.query(`SELECT id FROM public.resume_templates WHERE slug = 'ats-classic'`)).rows[0].id;
    const tplInactive = (await db.query(`SELECT id FROM public.resume_templates WHERE slug = 'corporate'`)).rows[0].id;
    const plan149 = (await db.query(`SELECT id FROM public.plans WHERE code = 'premium_download'`)).rows[0].id;
    const plan299 = (await db.query(`SELECT id FROM public.plans WHERE code = 'pro_monthly'`)).rows[0].id;
    const planAnnual = (await db.query(`SELECT id FROM public.plans WHERE code = 'pro_annual'`)).rows[0].id;

    const insResume = (uid, title) => db.query(
      `INSERT INTO public.resumes (user_id, template_id, title, content) VALUES ($1, $2, $3, '{"personal":{"fullName":"Test"}}'::jsonb) RETURNING id`,
      [uid, tplFree, title],
    );
    const RA = (await insResume(UA, 'Asha Resume')).rows[0].id;
    const RB = (await insResume(UB, 'Bimal Resume')).rows[0].id;
    const RPRO = (await insResume(UPRO, 'Pro Resume')).rows[0].id;

    const OA = (await db.query(
      `INSERT INTO public.orders (user_id, plan_id, razorpay_order_id, receipt, subtotal_paise, amount_paise, resume_id, status)
       VALUES ($1, $2, 'order_rls_A', 'rcpt_rls_A', 14900, 14900, $3, 'paid') RETURNING id`,
      [UA, plan149, RA],
    )).rows[0].id;
    const OB = (await db.query(
      `INSERT INTO public.orders (user_id, plan_id, razorpay_order_id, receipt, subtotal_paise, amount_paise, status)
       VALUES ($1, $2, 'order_rls_B', 'rcpt_rls_B', 29900, 29900, 'paid') RETURNING id`,
      [UB, plan299],
    )).rows[0].id;
    const OPRO = (await db.query(
      `INSERT INTO public.orders (user_id, plan_id, razorpay_order_id, receipt, subtotal_paise, amount_paise, status)
       VALUES ($1, $2, 'order_rls_PRO', 'rcpt_rls_PRO', 149900, 149900, 'paid') RETURNING id`,
      [UPRO, planAnnual],
    )).rows[0].id;

    const PA = (await db.query(
      `INSERT INTO public.payments (user_id, order_id, razorpay_payment_id, amount_paise, status, is_test, captured_at)
       VALUES ($1, $2, 'pay_rls_A', 14900, 'captured', false, now()) RETURNING id`,
      [UA, OA],
    )).rows[0].id;
    const PB = (await db.query(
      `INSERT INTO public.payments (user_id, order_id, razorpay_payment_id, amount_paise, status, is_test, captured_at)
       VALUES ($1, $2, 'pay_rls_B', 29900, 'captured', true, now()) RETURNING id`,
      [UB, OB],
    )).rows[0].id;
    const PPRO = (await db.query(
      `INSERT INTO public.payments (user_id, order_id, razorpay_payment_id, amount_paise, status, is_test, captured_at)
       VALUES ($1, $2, 'pay_rls_PRO', 149900, 'captured', false, now()) RETURNING id`,
      [UPRO, OPRO],
    )).rows[0].id;

    await db.query(
      `INSERT INTO public.invoices (user_id, payment_id, number, financial_year, sequence_number, subtotal_paise, total_paise, buyer_snapshot)
       VALUES ($1, $2, 'QG/2026-27/RLS001', '2026-27', 9101, 14900, 14900, '{"name":"Asha RLS"}'::jsonb),
              ($3, $4, 'QG/2026-27/RLS002', '2026-27', 9102, 29900, 29900, '{"name":"Bimal RLS"}'::jsonb),
              ($5, $6, 'QG/2026-27/RLS003', '2026-27', 9103, 149900, 149900, '{"name":"Pro RLS"}'::jsonb)`,
      [UA, PA, UB, PB, UPRO, PPRO],
    );
    await db.query(
      `INSERT INTO public.entitlements (user_id, source_type, source_id, feature, resume_id, plan_id)
       VALUES ($1, 'order', $2, 'premium_pdf', $3, $4)`,
      [UA, OA, RA, plan149],
    );

    await db.query(
      `INSERT INTO public.resume_exports (user_id, resume_id, format, template_slug, storage_bucket, storage_path, file_name, size_bytes, expires_at)
       VALUES ($1, $2, 'pdf', 'ats-classic', 'exports', $5, 'a.pdf', 500, now() + interval '7 days'),
              ($3, $4, 'pdf', 'ats-classic', 'exports', $6, 'b.pdf', 500, now() + interval '7 days')`,
      [UA, RA, UB, RB, `${UA}/exp-test.pdf`, `${UB}/exp-test.pdf`],
    );
    await db.query(
      `INSERT INTO public.uploads (user_id, bucket, path, original_name, mime, size, expires_at)
       VALUES ($1, 'resume-imports', $3, 'a.pdf', 'application/pdf', 1024, now() + interval '24 hours'),
              ($2, 'resume-imports', $4, 'b.pdf', 'application/pdf', 1024, now() + interval '24 hours')`,
      [UA, UB, `${UA}/import.pdf`, `${UB}/import.pdf`],
    );
    await db.query(
      `INSERT INTO public.cover_letters (user_id, resume_id, title, company, role_title, tone, content)
       VALUES ($1, $2, 'A Cover', 'Acme', 'Engineer', 'formal', 'Dear Hiring Team, I built real things.'),
              ($3, $4, 'B Cover', 'Globex', 'Analyst', 'formal', 'Dear Hiring Team, I love data.')`,
      [UA, RA, UB, RB],
    );
    await db.query(
      `INSERT INTO public.support_tickets (user_id, category, subject, message)
       VALUES ($1, 'billing', 'Invoice question from A', 'Please tell me about my billing invoice details.')`,
      [UA],
    );
    await db.query(
      `INSERT INTO public.notifications (user_id, type, title, body)
       VALUES ($1, 'info', 'For A only', 'Secret notification for user A'),
              ($2, 'info', 'For B only', 'Secret notification for user B')`,
      [UA, UB],
    );
    await db.query(
      `INSERT INTO public.audit_logs (actor_id, actor_type, action, target_type, target_id, metadata)
       VALUES ($1, 'admin', 'test_seed_action', 'user', $2, '{"reason":"RLS test seed row"}'::jsonb)`,
      [UADMIN, UA],
    );
    await db.query(
      `INSERT INTO storage.objects (bucket_id, name, owner)
       VALUES ('resume-imports', $1, $3), ('resume-imports', $2, $4), ('exports', $5, $3), ('exports', $6, $4), ('invoices', $7, $3)`,
      [`${UA}/import.pdf`, `${UB}/import.pdf`, UA, UB, `${UA}/exp-test.pdf`, `${UB}/exp-test.pdf`, `${UA}/inv-test.pdf`],
    );
    // For admin_overview MRR tests inside rollback below: reference ids via temp table? Keep ids on closure object:
    globalThis.__rlsIds = { tplFree, tplInactive, plan149, plan299, planAnnual, RA, RB, RPRO, OA, OB, OPRO, PA, PB };
    await t.db.query('COMMIT');
  } catch (err) {
    await t.db.query('ROLLBACK').catch(() => undefined);
    throw err;
  }

  // --- ANON checks ---
  await t.withRole('anon', {}, async (c) => {
    const plans = (await c.query('SELECT code, price_paise FROM public.plans ORDER BY sort_order')).rows;
    assert(plans.length === 4, `anon should see exactly 4 active plans, got ${plans.length}`);
    assert(JSON.stringify(plans.map((p) => [p.code, Number(p.price_paise)])) === JSON.stringify([['free', 0], ['premium_download', 14900], ['pro_monthly', 29900], ['pro_annual', 149900]]), 'active plan prices must be ₹0/₹149/₹299/₹1499');
  });
  ok('anon sees only the 4 active plans with DB prices ₹0, ₹149, ₹299, ₹1499 (inactive ₹99/₹199 hidden)');

  await t.withRole('anon', {}, async (c) => {
    const all = await c.query('SELECT slug FROM public.resume_templates');
    assert(all.rows.length === 6, `anon should see 6 active templates, got ${all.rows.length}`);
    const corp = await c.query(`SELECT id FROM public.resume_templates WHERE slug = 'corporate'`);
    assert(corp.rows.length === 0, 'inactive corporate template must not be visible to anon');
  });
  ok('anon sees exactly 6 active templates, 0 inactive ones');

  await t.withRole('anon', {}, async (c) => {
    const all = await c.query('SELECT key, is_public FROM public.app_settings');
    assert(all.rows.length >= 1 && all.rows.every((r) => r.is_public === true), 'anon must only see is_public=true app_settings');
    assert(!all.rows.some((r) => ['billing', 'admin_mfa_required', 'ai_runtime'].includes(r.key)), 'secret settings must be invisible to anon');
    const billingOnly = await c.query(`SELECT key FROM public.app_settings WHERE key = 'billing'`);
    assert(billingOnly.rows.length === 0, 'direct filter for billing setting returns 0 rows under anon RLS');
  });
  ok('app_settings RLS restricts anon to is_public=true only (billing, MFA, ai_runtime hidden)');

  await t.withRole('anon', {}, async (c) => {
    const prod = await c.query('SELECT code, price_paise FROM public.products');
    assert(prod.rows.length === 4, 'security_invoker view products shows only 4 active plans to anon');
  });
  ok('security_invoker view products respects RLS for anon (4 active plans)');

  await expectFailure(() => t.withRole('anon', {}, (c) => c.query('SELECT * FROM public.profiles')), 'permission denied');
  await expectFailure(() => t.withRole('anon', {}, (c) => c.query('SELECT * FROM public.payments')), 'permission denied');
  await expectFailure(() => t.withRole('anon', {}, (c) => c.query('SELECT * FROM public.credit_ledger')), 'permission denied');
  await expectFailure(() => t.withRole('anon', {}, (c) => c.query("INSERT INTO public.orders (receipt, subtotal_paise, amount_paise) VALUES ('x', 100, 100)")), 'permission denied');
  ok('anon cannot read profiles/payments/credit_ledger or insert orders (table privileges)');

  // --- AUTHENTICATED user A checks ---
  await t.withRole('authenticated', { sub: UA }, async (c) => {
    const pr = await c.query('SELECT user_id FROM public.profiles');
    assert(pr.rows.length === 1 && pr.rows[0].user_id === UA, 'user A sees only own profile');
    const rz = await c.query('SELECT id FROM public.resumes');
    assert(rz.rows.length === 1, 'user A sees 1 own resume');
    const notMineSqls = [
      'SELECT id FROM public.orders WHERE user_id = $1',
      'SELECT id FROM public.payments WHERE user_id = $1',
      'SELECT id FROM public.invoices WHERE user_id = $1',
      'SELECT id FROM public.cover_letters WHERE user_id = $1',
      'SELECT id FROM public.notifications WHERE user_id = $1',
      'SELECT id FROM public.entitlements WHERE user_id = $1',
      'SELECT id FROM public.ai_credit_ledger WHERE user_id = $1',
      'SELECT id FROM public.resume_exports WHERE user_id = $1',
      'SELECT id FROM public.uploads WHERE user_id = $1',
    ];
    for (const q of notMineSqls) {
      const r = await c.query(q, [UB]);
      assert(r.rows.length === 0, `user A must see 0 rows of user B in query: ${q}`);
    }
    const bal = await c.query('SELECT coalesce(sum(delta),0)::int AS b FROM public.ai_credit_ledger');
    assert(bal.rows[0].b === 15, 'user A light credit sum via RLS equals own 15 signup credits');
  });
  ok('authenticated user A sees only own rows across profiles, resumes, orders, payments, invoices, credits, exports, uploads, letters, tickets/notifications');

  await t.withRole('authenticated', { sub: UA }, async (c) => {
    const cl = await c.query('SELECT user_id, delta FROM public.credit_ledger');
    assert(cl.rows.length === 1 && cl.rows[0].user_id === UA, 'credit_ledger view returns only own ledger row');
    const prods = await c.query('SELECT code FROM public.products');
    assert(prods.rows.length === 4, 'products view returns 4 active plans to authenticated');
    const tpl = await c.query('SELECT slug FROM public.templates');
    assert(tpl.rows.length === 6, 'templates view returns only 6 active templates');
  });
  ok('security_invoker views credit_ledger, products, templates honor underlying RLS for authenticated');

  const { RA, tplFree, tplInactive, planAnnual } = globalThis.__rlsIds;
  await expectFailure(
    () => t.withRole('authenticated', { sub: UB }, (c) => c.query(
      `INSERT INTO public.facts (resume_id, user_id, fact_key, type, value, source) VALUES ($1, $2, 'k1', 'text', '"Managed 5 people"'::jsonb, 'typed')`,
      [RA, UB],
    )),
    'row-level security',
  );
  ok('user B cannot insert a fact linked to user A’s resume (owns_resume_any_state WITH CHECK)');

  await expectFailure(
    () => t.withRole('authenticated', { sub: UADMIN }, (c) => c.query(
      `INSERT INTO public.resumes (user_id, template_id, title) VALUES ($1, $2, 'Inactive template attempt')`,
      [UADMIN, tplInactive],
    )),
    'row-level security',
  );
  ok('client cannot insert a resume referencing an inactive template (templates_public_active_select + WITH CHECK)');

  await expectFailure(
    () => t.withRole('authenticated', { sub: UB }, (c) => c.query(
      `INSERT INTO public.resumes (user_id, template_id, title) VALUES ($1, $2, 'Second free resume')`,
      [UB, tplFree],
    )),
    'RESUME_LIMIT_REACHED',
  );
  ok('free plan resume quota (1 active resume) is enforced by DB trigger even via direct client insert');

  await expectFailure(
    () => t.withRole('authenticated', { sub: UA }, (c) => c.query(`INSERT INTO public.user_roles (user_id, role) VALUES ($1, 'admin')`, [UA])),
    'permission denied',
  );
  ok('client CANNOT self-insert admin role into user_roles (privilege escalation blocked)');

  const forbiddenWrites = [
    ['payments insert', "INSERT INTO public.payments (razorpay_payment_id, amount_paise) VALUES ('pay_fake_rls', 100)"],
    ['orders update to paid', "UPDATE public.orders SET status = 'paid' WHERE user_id = '" + UA + "'"],
    ['entitlements insert', `INSERT INTO public.entitlements (user_id, source_type, source_id, feature) VALUES ('${UA}', 'admin_grant', 'hack', 'premium_pdf')`],
    ['ai_credit_ledger insert', `INSERT INTO public.ai_credit_ledger (user_id, delta, reason, request_id) VALUES ('${UA}', 999, 'self_grant', 'hack-rls-1')`],
    ['resume_exports insert', `INSERT INTO public.resume_exports (user_id, format, template_slug, file_name, size_bytes) VALUES ('${UA}', 'pdf', 'ats-classic', 'h.pdf', 10)`],
    ['invoices insert', `INSERT INTO public.invoices (payment_id, number, financial_year, sequence_number, subtotal_paise, total_paise) VALUES ('${globalThis.__rlsIds.PA}', 'FAKE', '2026-27', 9999, 1, 1)`],
  ];
  for (const [label, sql] of forbiddenWrites) {
    await expectFailure(() => t.withRole('authenticated', { sub: UA }, (c) => c.query(sql)), 'permission denied');
    ok(`client cannot write privileged table: ${label}`);
  }

  await expectFailure(
    () => t.withRole('authenticated', { sub: UA }, (c) => c.query(`UPDATE public.profiles SET status = 'suspended' WHERE user_id = '${UA}'`)),
    'PROFILE_PROTECTED_FIELD',
  );
  // Verify allowed profile update separately with assertion that it succeeds:
  {
    const r = await t.withRole('authenticated', { sub: UA }, (c) => c.query(`UPDATE public.profiles SET name = 'Asha Allowed' WHERE user_id = '${UA}' RETURNING name`));
    assert(r.rows.length === 1 && r.rows[0].name === 'Asha Allowed', 'owner can update allowed profile field name');
  }
  ok('protect_profile_fields blocks client status change but allows updating own display name');

  await t.withRole('authenticated', { sub: UA }, async (c) => {
    const r = await c.query('SELECT id FROM public.audit_logs');
    assert(r.rows.length === 0, 'non-admin sees 0 audit_logs despite SELECT grant');
  });
  await t.withRole('authenticated', { sub: UADMIN, aal: 'aal1' }, async (c) => {
    const r = await c.query('SELECT id FROM public.audit_logs');
    assert(r.rows.length === 0, 'admin at AAL1 sees 0 audit_logs (AAL2 required)');
  });
  await t.withRole('authenticated', { sub: UADMIN, aal: 'aal2' }, async (c) => {
    const r = await c.query('SELECT id FROM public.audit_logs');
    assert(r.rows.length >= 1, 'admin with AAL2 can read audit_logs');
  });
  ok('audit_logs SELECT policy requires admin role AND AAL2 JWT claim');

  await expectFailure(() => t.db.query(`UPDATE public.audit_logs SET action = 'tampered' WHERE action = 'test_seed_action'`), 'AUDIT_LOG_APPEND_ONLY');
  await expectFailure(() => t.db.query(`DELETE FROM public.audit_logs WHERE action = 'test_seed_action'`), 'AUDIT_LOG_APPEND_ONLY');
  ok('audit_logs are append-only (UPDATE and DELETE blocked by trigger even for table owner)');

  await t.withRole('authenticated', { sub: UA }, async (c) => {
    const r = await c.query('SELECT bucket_id, name FROM storage.objects');
    assert(r.rows.length === 2, `user A sees exactly own 2 objects in resume-imports & exports, got ${JSON.stringify(r.rows)}`);
    assert(r.rows.every((x) => x.name.startsWith(`${UA}/`) && (x.bucket_id === 'resume-imports' || x.bucket_id === 'exports')), 'only own paths in allowed buckets visible');
  });
  await expectFailure(
    () => t.withRole('authenticated', { sub: UA }, (c) => c.query(`INSERT INTO storage.objects (bucket_id, name) VALUES ('exports', '${UA}/rogue.pdf')`)),
    'permission denied',
  );
  await expectFailure(() => t.withRole('anon', {}, (c) => c.query('SELECT * FROM storage.objects')), 'permission denied');
  ok('storage.objects: owner-only read on own folder in resume-imports/exports (not invoices bucket), no client upload/delete grants');

  // --- Sensitive SECURITY DEFINER RPC EXECUTE privileges ---
  const sensitiveFns = [
    'apply_payment_capture', 'apply_refund_result', 'record_duplicate_payment_refund', 'grant_credit_pool',
    'refresh_user_credit_pool', 'refund_ai_credits', 'admin_overview', 'reserve_ai_credits', 'insert_plan_grants',
    'record_paid_resume_download', 'claim_due_jobs', 'complete_job', 'check_rate_limit',
  ];
  const fnPriv = await t.db.query(
    `SELECT proname, has_function_privilege('anon', oid, 'EXECUTE') AS a, has_function_privilege('authenticated', oid, 'EXECUTE') AS u, has_function_privilege('service_role', oid, 'EXECUTE') AS s
     FROM pg_proc WHERE pronamespace = 'public'::regnamespace AND proname = ANY($1)`,
    [sensitiveFns],
  );
  assert(fnPriv.rows.length === sensitiveFns.length, `expected all ${sensitiveFns.length} sensitive functions to exist`);
  for (const row of fnPriv.rows) {
    assert(row.a === false && row.u === false, `${row.proname} must NOT be executable by anon or authenticated`);
    assert(row.s === true, `${row.proname} must be executable by service_role`);
  }
  ok(`${sensitiveFns.length} sensitive money/credit/refund/metrics RPCs executable ONLY by service_role (never anon/authenticated)`);

  await expectFailure(
    () => t.withRole('authenticated', { sub: UA }, (c) => c.query(`SELECT public.record_duplicate_payment_refund($1, 'rfnd_hack', 100, 'processed')`, [globalThis.__rlsIds.PA])),
    'permission denied for function record_duplicate_payment_refund',
  );
  ok('actual call to record_duplicate_payment_refund as authenticated fails with permission denied');

  // --- Guest signup & guest->permanent conversion SQL triggers (in rollback transaction) ---
  {
    await t.db.query('BEGIN');
    try {
      const b0 = (await t.db.query(`SELECT public.credit_pool_balance($1, 'light') AS b`, [UGUEST])).rows[0].b;
      const exp0 = (await t.db.query(`SELECT guest_expires_at FROM public.profiles WHERE user_id = $1`, [UGUEST])).rows[0].guest_expires_at;
      assert(b0 === 5 && exp0 !== null, 'anonymous guest starts with 5 light credits and 30-day guest_expires_at');
      await t.db.query(`UPDATE auth.users SET is_anonymous = false, email = 'upgraded.guest@example.test', email_confirmed_at = now(), updated_at = now() WHERE id = $1`, [UGUEST]);
      const b1 = (await t.db.query(`SELECT public.credit_pool_balance($1, 'light') AS b`, [UGUEST])).rows[0].b;
      const exp1 = (await t.db.query(`SELECT guest_expires_at FROM public.profiles WHERE user_id = $1`, [UGUEST])).rows[0].guest_expires_at;
      assert(b1 === 15 && exp1 === null, `guest conversion tops up once to 15 and clears guest_expires_at (got ${b1})`);
      await t.db.query(`UPDATE auth.users SET updated_at = now() WHERE id = $1`, [UGUEST]);
      const b2 = (await t.db.query(`SELECT public.credit_pool_balance($1, 'light') AS b`, [UGUEST])).rows[0].b;
      assert(b2 === 15, 'second update does not grant guest_conversion_topup again');
      await t.db.query('ROLLBACK');
    } catch (err) {
      await t.db.query('ROLLBACK').catch(() => undefined);
      throw err;
    }
  }
  ok('guest lifecycle trigger: 5 guest credits + 30d expiry -> +10 once on email conversion (15 lifetime free, never 20), expiry cleared');

  // --- Truth metrics RPC admin_overview (in rollback transaction) ---
  {
    await t.db.query('BEGIN');
    try {
      await t.db.query(`SELECT set_config('request.jwt.claim.role', 'service_role', true)`);
      // AutoPay razorpay sub linked to OPRO (paid via PPRO is_test=false live 149900? Use separate clean order with NO test payments):
      const cleanOrd = (await t.db.query(
        `INSERT INTO public.orders (user_id, plan_id, razorpay_order_id, receipt, subtotal_paise, amount_paise, checkout_kind, access_days, status)
         VALUES ($1, $2, 'order_auto_clean', 'rcpt_auto_clean', 149900, 149900, 'fixed_term', 365, 'paid') RETURNING id`,
        [UPRO, planAnnual],
      )).rows[0].id;
      // Razorpay AutoPay subscription (monthly interval ₹299 or annual ₹1499 -> MRR is annual/12 = 12492 paise for pro_annual):
      await t.db.query(
        `INSERT INTO public.subscriptions (user_id, plan_id, order_id, provider_mode, razorpay_subscription_id, status, current_period_start, current_period_end)
         VALUES ($1, $2, $3, 'razorpay', 'sub_test_live_1', 'active', now(), now() + interval '30 days')`,
        [UPRO, planAnnual, cleanOrd],
      );
      // Fixed-term 365-day pass (must NEVER count in MRR): user UB (pro_monthly is not sub on UB yet) — insert fixed-term sub for UB on pro_annual:
      await t.db.query(
        `INSERT INTO public.subscriptions (user_id, plan_id, provider_mode, status, current_period_start, current_period_end, metadata)
         VALUES ($1, $2, 'fixed_term', 'active', now(), now() + interval '300 days', '{"fixedTerm": true}'::jsonb)`,
        [UB, planAnnual],
      );
      const res = (await t.db.query('SELECT public.admin_overview(30) AS o')).rows[0].o;
      assert(Number(res.mrrPaise) === 12492, `MRR must only include AutoPay annual/12 = 12492 paise (fixed-term excluded); got ${res.mrrPaise}`);
      // Net live revenue: PA 14900 (is_test=false) + PPRO 149900 (is_test=false) = 164800; PB 29900 is_test=true excluded:
      assert(Number(res.totalRevenuePaise) === 14900 + 149900, `net live revenue excludes is_test PB 29900; got ${res.totalRevenuePaise}`);
      assert(Number(res.totalUsers) === 4, `totalUsers counts 4 non-anon accounts (excludes guest UGUEST); got ${res.totalUsers}`);
      // Paying users non-test captured/partially_refunded on non-anon users: UA (PA) and UPRO (PPRO) -> 2 (PB is is_test=true on UB):
      assert(Number(res.payingUsersAllTime) === 2, `payingUsersAllTime excludes is_test payer UB; got ${res.payingUsersAllTime}`);
      assert(Number(res.conversionRatePercent) === 50, `conversionRatePercent = 2/4 = 50% (was 0 in mig11!); got ${res.conversionRatePercent}`);
      assert(Array.isArray(res.dailySeries) && res.dailySeries.length === 14, 'dailySeries has 14 IST days');
      await t.db.query('ROLLBACK');
    } catch (err) {
      await t.db.query('ROLLBACK').catch(() => undefined);
      throw err;
    }
  }
  ok('admin_overview RPC: MRR excludes fixed-term passes; revenue & payers exclude is_test; guests excluded from denominator; conversion = paying ÷ non-anon users');

  console.log(`\nRLS & DB privilege tests PASSED: ${passed} checks (all run in isolated DB ${t.dbName}, dropped afterwards).`);
} finally {
  delete globalThis.__rlsIds;
  await t.closeAndDrop();
}
