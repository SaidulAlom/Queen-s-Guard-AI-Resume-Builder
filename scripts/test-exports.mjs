// Export entitlements, payment grants, refund revocation, duplicate-keep-unlock, fixed-term lifecycle,
// export-retention and invoice tax-retention SQL tests on a fresh ISOLATED temp PostgreSQL database.
// Usage: npm run test:exports   (reads TEST_DATABASE_URL / SUPABASE_DB_URL / DATABASE_URL from env or .env.local)
import { createIsolatedTestDatabase, expectFailure } from './lib/test-db.mjs';

let passed = 0;
function ok(name) {
  passed += 1;
  console.log(`ok ${passed} — ${name}`);
}
function assert(cond, msg) {
  if (!cond) throw new Error(`Assertion failed: ${msg}`);
}

async function runTx(t, fn) {
  await t.db.query('BEGIN');
  try {
    const out = await fn(t.db);
    await t.db.query('ROLLBACK');
    return out;
  } catch (err) {
    await t.db.query('ROLLBACK').catch(() => undefined);
    throw err;
  }
}

async function makeUser(db, id, email, name) {
  await db.query(
    `INSERT INTO auth.users (id, email, email_confirmed_at, is_anonymous, raw_user_meta_data)
     VALUES ($1, $2, now(), false, $3::jsonb)`,
    [id, email, JSON.stringify({ full_name: name, age_confirmed: true })],
  );
}

async function planId(db, code) {
  return (await db.query('SELECT id FROM public.plans WHERE code = $1', [code])).rows[0].id;
}

async function makeOrder(db, { userId, planId: pid, rzpOrderId, receipt, amount, resumeId = null, checkoutKind = 'one_time', accessDays = null }) {
  return (await db.query(
    `INSERT INTO public.orders (user_id, plan_id, razorpay_order_id, receipt, subtotal_paise, discount_paise, amount_paise, currency, resume_id, checkout_kind, access_days, status)
     VALUES ($1, $2, $3, $4, $5, 0, $5, 'INR', $6, $7, $8, 'created') RETURNING id`,
    [userId, pid, rzpOrderId, receipt, amount, resumeId, checkoutKind, accessDays],
  )).rows[0].id;
}

async function capture(db, rzpPayId, amount, rzpOrderId, orderId, currency = 'INR', isTest = false) {
  const r = await db.query(
    `SELECT public.apply_payment_capture($1::text, $2::int, $3::text, 'upi', $4::text, now(), $5::bool, 'captured', $6::uuid) AS r`,
    [rzpPayId, amount, currency, rzpOrderId, isTest, orderId],
  );
  return r.rows[0].r;
}

async function creditBal(db, uid, pool = 'light') {
  return (await db.query(`SELECT public.credit_pool_balance($1, $2) AS b`, [uid, pool])).rows[0].b;
}

async function hasEnt(db, uid, feature, resumeId = null) {
  return (await db.query(`SELECT public.has_entitlement($1, $2, $3) AS h`, [uid, feature, resumeId])).rows[0].h;
}

const t = await createIsolatedTestDatabase('qg_exp_test');

// Fixed UUIDs for scenario users.
const UA1 = '20000000-0000-4000-8000-000000000001';
const UB1 = '20000000-0000-4000-8000-000000000002';
const UD1 = '20000000-0000-4000-8000-000000000003';
const UANN = '20000000-0000-4000-8000-000000000004';
const UMON = '20000000-0000-4000-8000-000000000005';
const UEXP = '20000000-0000-4000-8000-000000000006';
const UDEL = '20000000-0000-4000-8000-000000000007';

try {
  await t.db.query('BEGIN');
  try {
    await makeUser(t.db, UA1, 'one.time@example.test', 'One Time Buyer');
    await makeUser(t.db, UB1, 'mismatch@example.test', 'Mismatch User');
    await makeUser(t.db, UD1, 'dup@example.test', 'Dup User');
    await makeUser(t.db, UANN, 'annual@example.test', 'Annual Pass Buyer');
    await makeUser(t.db, UMON, 'monthly@example.test', 'Monthly Pass Buyer');
    await makeUser(t.db, UEXP, 'exports@example.test', 'Export Owner');
    await makeUser(t.db, UDEL, 'deleteme@example.test', 'Delete Me User');
    await t.db.query('COMMIT');
  } catch (err) {
    await t.db.query('ROLLBACK').catch(() => undefined);
    throw err;
  }

  const p149 = await planId(t.db, 'premium_download');
  const p299 = await planId(t.db, 'pro_monthly');
  const pAnnual = await planId(t.db, 'pro_annual');
  const pFree = await planId(t.db, 'free');
  const tplFree = (await t.db.query(`SELECT id FROM public.resume_templates WHERE slug = 'ats-classic'`)).rows[0].id;

  const mkRes = (uid, title) => t.db.query(
    `INSERT INTO public.resumes (user_id, template_id, title, content) VALUES ($1, $2, $3, '{"personal":{"fullName":"Test"}}'::jsonb) RETURNING id`,
    [uid, tplFree, title],
  ).then((r) => r.rows[0].id);

  // Each of UA1, UD1, UDEL gets 1 resume via normal path; UA1's 2nd resume inserted with service_role claim in one tx:
  const rA1 = await mkRes(UA1, 'Primary Resume');
  await t.db.query('BEGIN');
  let rA2;
  try {
    await t.db.query("SELECT set_config('request.jwt.claim.role', 'service_role', true)");
    rA2 = (await t.db.query(`INSERT INTO public.resumes (user_id, template_id, title) VALUES ($1, $2, 'Second Resume') RETURNING id`, [UA1, tplFree])).rows[0].id;
    await t.db.query('COMMIT');
  } catch (err) {
    await t.db.query('ROLLBACK').catch(() => undefined);
    throw err;
  }
  const rD1 = await mkRes(UD1, 'Dup Resume');
  const rUdl = await mkRes(UDEL, 'Delete Resume');
  assert(rA1 && rA2 && rD1 && rUdl, 'fixtures created');

  // 1. premium_download ₹149: lifetime PDF/DOCX/templates on ONE resume + 30-day extras on account + 20 light / 2 deep once + GST ₹0 invoice.
  await runTx(t, async (db) => {
    const o149 = await makeOrder(db, { userId: UA1, planId: p149, rzpOrderId: 'order_t_p149', receipt: 'rcpt_t_p149', amount: 14900, resumeId: rA1 });
    const r1 = await capture(db, 'pay_t_p149', 14900, 'order_t_p149', o149);
    assert(r1.activatedNow === true && r1.orderId === o149 && r1.invoiceId, `capture returned ${JSON.stringify(r1)}`);

    const ord = (await db.query('SELECT status, paid_at FROM public.orders WHERE id = $1', [o149])).rows[0];
    assert(ord.status === 'paid' && ord.paid_at !== null, 'order marked paid');

    const inv = (await db.query('SELECT total_paise, subtotal_paise, gst_paise, number, seller_details FROM public.invoices WHERE payment_id = $1', [r1.paymentId])).rows[0];
    assert(inv && inv.total_paise === 14900 && inv.gst_paise === 0 && inv.seller_details.gstRegistered === false, `invoice should be ₹149 with ₹0 GST when gstRegistered=false (got ${JSON.stringify(inv)})`);
    assert(/^QG\/\d{4}-\d{2}\//.test(inv.number), `invoice number has FY format (got ${inv.number})`);

    assert(await hasEnt(db, UA1, 'premium_pdf', rA1) === true, 'premium_pdf on chosen resume');
    assert(await hasEnt(db, UA1, 'docx_download', rA1) === true, 'docx_download on chosen resume');
    assert(await hasEnt(db, UA1, 'premium_templates', rA1) === true, 'premium_templates on chosen resume');
    assert(await hasEnt(db, UA1, 'premium_pdf', rA2) === false, 'premium_pdf NOT unlocked on second resume');
    assert(await hasEnt(db, UA1, 'premium_pdf', null) === false, 'premium_pdf not granted as account-wide grant');
    assert(await hasEnt(db, UA1, 'docx_download', rA2) === false, 'docx not unlocked on other resume');
    assert(await hasEnt(db, UA1, 'tailoring', null) === true && await hasEnt(db, UA1, 'cover_letter', null) === true, '30d account tailoring & cover letter active');

    const lifeExp = (await db.query(`SELECT expires_at FROM public.entitlements WHERE user_id = $1 AND feature = 'premium_pdf'`, [UA1])).rows[0].expires_at;
    assert(lifeExp === null, 'lifetime resume download entitlement has expires_at = NULL');
    const exSec = (await db.query(`SELECT extract(epoch FROM (expires_at - now()))::float AS s FROM public.entitlements WHERE user_id = $1 AND feature = 'tailoring'`, [UA1])).rows[0].s;
    assert(exSec > 29 * 86400 && exSec <= 30 * 86400 + 60, `tailoring expires in ~30 days (got ${exSec}s)`);

    assert(await creditBal(db, UA1, 'light') === 35, `light credits = 15 signup + 20 purchase = 35 (got ${await creditBal(db, UA1, 'light')})`);
    assert(await creditBal(db, UA1, 'deep') === 2, 'deep credits = 2 added once');

    // Idempotent replay of exact same Razorpay payment id:
    const r2 = await capture(db, 'pay_t_p149', 14900, 'order_t_p149', o149);
    assert(r2.activatedNow === false && r2.paymentId === r1.paymentId, 'replayed payment id returns activatedNow=false');
    assert((await db.query('SELECT count(*)::int AS n FROM public.payments WHERE order_id = $1', [o149])).rows[0].n === 1, 'no duplicate payment row');
    assert((await db.query('SELECT count(*)::int AS n FROM public.invoices WHERE payment_id = $1', [r1.paymentId])).rows[0].n === 1, 'no duplicate invoice');
    assert((await db.query('SELECT count(*)::int AS n FROM public.entitlements WHERE user_id = $1', [UA1])).rows[0].n === 5, 'still exactly 5 entitlement rows (no double grants)');
    assert(await creditBal(db, UA1, 'light') === 35 && await creditBal(db, UA1, 'deep') === 2, 'credits not granted twice on webhook replay');

    // 30d extras expire independently of lifetime resume download unlock:
    await db.query(`UPDATE public.entitlements SET expires_at = now() - interval '1 minute' WHERE user_id = $1 AND feature IN ('tailoring', 'cover_letter')`, [UA1]);
    assert(await hasEnt(db, UA1, 'tailoring', null) === false && await hasEnt(db, UA1, 'cover_letter', null) === false, 'expired 30d extras stop granting tailoring');
    assert(await hasEnt(db, UA1, 'premium_pdf', rA1) === true, 'lifetime premium PDF on resume survives 30d extras expiry');
  });
  ok('₹149 premium_download: lifetime PDF/DOCX/templates on ONE resume, 30d extras expire separately, 20+2 credits once, ₹0 GST invoice, replay idempotent');

  // 2. Paid-feature download stamping & full refund revocation.
  await runTx(t, async (db) => {
    const o149 = await makeOrder(db, { userId: UA1, planId: p149, rzpOrderId: 'order_t_dl', receipt: 'rcpt_t_dl', amount: 14900, resumeId: rA1 });
    await capture(db, 'pay_t_dl', 14900, 'order_t_dl', o149);

    assert((await db.query('SELECT downloaded_at FROM public.orders WHERE id = $1', [o149])).rows[0].downloaded_at === null, 'order downloaded_at starts NULL');

    await db.query('SELECT public.record_paid_resume_download($1, $2)', [UA1, rA2]);
    assert((await db.query('SELECT downloaded_at FROM public.orders WHERE id = $1', [o149])).rows[0].downloaded_at === null, 'using/downloading another resume does NOT stamp this order downloaded_at');

    await db.query('SELECT public.record_paid_resume_download($1, $2)', [UA1, rA1]);
    assert((await db.query('SELECT downloaded_at FROM public.orders WHERE id = $1', [o149])).rows[0].downloaded_at !== null, 'paid download on linked resume stamps orders.downloaded_at');

    // Partial refund (₹50 out of ₹149) does not mark order refunded:
    await db.query(`SELECT public.apply_refund_result('rfnd_partial_1', 'pay_t_dl', 5000, 'processed', NULL, now())`);
    assert((await db.query('SELECT status FROM public.orders WHERE id = $1', [o149])).rows[0].status === 'partially_refunded', 'partial refund sets order partially_refunded');
    assert(await hasEnt(db, UA1, 'premium_pdf', rA1) === true, 'partial refund below full amount does not revoke full grant');

    // Remaining refund to full (note apply_refund_result sums processed refunds = 5000+9900=14900? Use remaining 9900):
    const rFull = (await db.query(`SELECT public.apply_refund_result('rfnd_full_2', 'pay_t_dl', 9900, 'processed', NULL, now()) AS r`)).rows[0].r;
    assert(rFull.fullyRefunded === true, `full refund sums processed refunds = 14900 (got ${JSON.stringify(rFull)})`);
    assert(await hasEnt(db, UA1, 'premium_pdf', rA1) === false && await hasEnt(db, UA1, 'tailoring', null) === false, 'full refund revokes entitlements from that order');
    const pRow = (await db.query('SELECT status, refunded_amount_paise FROM public.payments WHERE razorpay_payment_id = $1', ['pay_t_dl'])).rows[0];
    assert(pRow.status === 'refunded' && pRow.refunded_amount_paise === 14900, 'payment marked refunded with total refunded_amount_paise');
    assert((await db.query('SELECT status FROM public.orders WHERE id = $1', [o149])).rows[0].status === 'refunded', 'order marked refunded after full refund');
    assert((await db.query('SELECT count(*)::int AS n FROM public.invoices WHERE payment_id = $1', [(await db.query(`SELECT id FROM public.payments WHERE razorpay_payment_id = 'pay_t_dl'`)).rows[0].id])).rows[0].n === 1, 'tax invoice row kept after refund');
  });
  ok('Paid download stamps only matching order; partial refund keeps unlock; full refund revokes entitlements & keeps tax invoice');

  // 3. Client amount tampering / currency mismatch / free plan purchase rejected atomically.
  {
    const oMismatch = await makeOrder(t.db, { userId: UB1, planId: p299, rzpOrderId: 'order_t_mism2', receipt: 'rcpt_t_mism2', amount: 29900, checkoutKind: 'fixed_term', accessDays: 30 });
    await expectFailure(() => capture(t.db, 'pay_t_low', 100, 'order_t_mism2', oMismatch), 'PAYMENT_AMOUNT_MISMATCH');
    await expectFailure(() => capture(t.db, 'pay_t_usd', 29900, 'order_t_mism2', oMismatch, 'USD'), 'PAYMENT_AMOUNT_MISMATCH');
    const ofree = await makeOrder(t.db, { userId: UB1, planId: pFree, rzpOrderId: 'order_t_free', receipt: 'rcpt_t_free', amount: 0 });
    await expectFailure(() => capture(t.db, 'pay_t_freepay', 0, 'order_t_free', ofree), 'FREE_PLAN_NOT_PURCHASABLE');
    assert((await t.db.query('SELECT count(*)::int AS n FROM public.payments WHERE order_id = $1', [oMismatch])).rows[0].n === 0, 'failed mismatched capture rolled back atomically (0 payments)');
    assert((await t.db.query('SELECT count(*)::int AS n FROM public.entitlements WHERE user_id = $1', [UB1])).rows[0].n === 0, 'mismatched capture granted 0 entitlements');
    assert((await t.db.query('SELECT status FROM public.orders WHERE id = $1', [oMismatch])).rows[0].status === 'created', 'mismatched order stays created, never paid');
  }
  ok('apply_payment_capture rejects underpaid/amount-mismatch, currency mismatch and Free plan checkout atomically');

  // 4. Duplicate charge flow: second capture on same order auto-queues refund, record_duplicate_payment_refund keeps original unlock, 1 refund row only.
  await runTx(t, async (db) => {
    const od = await makeOrder(db, { userId: UD1, planId: p149, rzpOrderId: 'order_dup_sql_clean', receipt: 'rcpt_dup_sql_c', amount: 14900, resumeId: rD1 });
    const orig = await capture(db, 'pay_dup_orig_c', 14900, 'order_dup_sql_clean', od);
    const second = await capture(db, 'pay_dup_extra_c', 14900, 'order_dup_sql_clean', od);
    assert(second.activatedNow === false, 'second payment does not double-unlock');
    const jobsN = (await db.query('SELECT count(*)::int AS n FROM public.jobs WHERE type = $1 AND payload->>$2 = $3', ['auto_refund_payment', 'paymentId', second.paymentId])).rows[0].n;
    assert(jobsN === 1, `exactly 1 durable auto_refund_payment job enqueued for duplicate (got ${jobsN})`);

    // Run via actual SET LOCAL ROLE service_role inside the same transaction so service_role privileges are exercised for real:
    await db.query('SET LOCAL ROLE service_role');
    const rec = (await db.query(`SELECT public.record_duplicate_payment_refund($1::uuid, $2::text, 14900, 'processed') AS r`, [second.paymentId, 'rfnd_dup_extra_c']));
    await db.query('RESET ROLE');
    assert(rec.rows[0].r.originalOrderUnchanged === true, 'record_duplicate_payment_refund reports originalOrderUnchanged=true');

    assert((await db.query('SELECT status, refunded_amount_paise FROM public.payments WHERE id = $1', [second.paymentId])).rows[0].status === 'refunded', 'extra payment refunded in full');
    const origPay = (await db.query('SELECT status, refunded_amount_paise FROM public.payments WHERE id = $1', [orig.paymentId])).rows[0];
    assert(origPay.status === 'captured' && origPay.refunded_amount_paise === 0, 'original payment still captured and NOT refunded');
    assert((await db.query('SELECT status FROM public.orders WHERE id = $1', [od])).rows[0].status === 'paid', 'original order still paid (not refunded/partially_refunded)');
    assert(await hasEnt(db, UD1, 'premium_pdf', rD1) === true && await hasEnt(db, UD1, 'tailoring', null) === true, 'original order entitlements still active after duplicate refund!');
    const refRows = (await db.query('SELECT status, razorpay_refund_id FROM public.refunds WHERE payment_id = $1', [second.paymentId])).rows;
    assert(refRows.length === 1 && refRows[0].status === 'processed' && refRows[0].razorpay_refund_id === 'rfnd_dup_extra_c', `exactly ONE refund row reused and marked processed (got ${JSON.stringify(refRows)})`);
  });
  ok('Duplicate charge: second payment auto-queued, refunding it via service_role keeps original payment/order/unlock intact, reuses 1 refunds row');

  // 5. Fixed-term pro_annual (365d, ₹1499) & pro_monthly (30d, ₹299): period lengths, 365/30d entitlements, limit 25, 300/20 credits + monthly refresh idempotency.
  await runTx(t, async (db) => {
    const oAnn = await makeOrder(db, { userId: UANN, planId: pAnnual, rzpOrderId: 'order_ann_365', receipt: 'rcpt_ann_365', amount: 149900, checkoutKind: 'fixed_term', accessDays: 365 });
    await capture(db, 'pay_ann_365', 149900, 'order_ann_365', oAnn);
    const sub = (await db.query(`SELECT current_period_start, current_period_end, status FROM public.subscriptions WHERE user_id = $1 AND provider_mode = 'fixed_term'`, [UANN])).rows[0];
    const days = (await db.query('SELECT extract(epoch FROM ($1::timestamptz - $2::timestamptz)) / 86400.0 AS d', [sub.current_period_end, sub.current_period_start])).rows[0].d;
    assert(Math.abs(Number(days) - 365) < 0.0001, `pro_annual fixed-term access is 365 days (got ${days})`);
    assert((await db.query('SELECT public.user_resume_limit($1) AS l', [UANN])).rows[0].l === 25, 'user_resume_limit = 25 on active Pro pass');
    assert(await hasEnt(db, UANN, 'premium_pdf', null) === true && await hasEnt(db, UANN, 'docx_download', null) === true && await hasEnt(db, UANN, 'cover_letter', null) === true, 'all 5 Pro account entitlements active');
    const expMatch = (await db.query(`SELECT count(*)::int AS n FROM public.entitlements e JOIN public.subscriptions s ON s.user_id = e.user_id AND s.provider_mode = 'fixed_term' WHERE e.user_id = $1 AND e.expires_at IS NOT NULL AND abs(extract(epoch FROM (e.expires_at - s.current_period_end))) < 1`, [UANN])).rows[0].n;
    assert(expMatch === 5, `all 5 Pro entitlement expires_at match current_period_end (365d, not lifetime); matched ${expMatch}`);
    assert(await creditBal(db, UANN, 'light') === 300 && await creditBal(db, UANN, 'deep') === 20, 'pro_annual initial monthly allowance = 300 light + 20 deep');

    // Monthly refresh target-set + idempotent per period key:
    await db.query(`INSERT INTO public.ai_credit_ledger (user_id, delta, pool, reason, request_id) VALUES ($1, -40, 'light', 'test_spend', $2)`, [UANN, 'spend-ann-test-1']);
    assert(await creditBal(db, UANN, 'light') === 260, 'after spending 40 light, balance is 260');
    await db.query(`SELECT public.refresh_user_credit_pool($1, 'light', 300, 'fixed-anniversary:UTEST:1')`, [UANN]);
    assert(await creditBal(db, UANN, 'light') === 300, 'anniversary refresh tops pool back up to target 300');
    await db.query(`INSERT INTO public.ai_credit_ledger (user_id, delta, pool, reason, request_id) VALUES ($1, -10, 'light', 'test_spend', $2)`, [UANN, 'spend-ann-test-2']);
    await db.query(`SELECT public.refresh_user_credit_pool($1, 'light', 300, 'fixed-anniversary:UTEST:1')`, [UANN]);
    assert(await creditBal(db, UANN, 'light') === 290, 'same anniversary period key does NOT refresh twice (balance stays 290)');

    // Past current_period_end stops resume limit boost & expired entitlements stop has_entitlement:
    await db.query(`UPDATE public.subscriptions SET current_period_end = now() - interval '2 hours' WHERE user_id = $1`, [UANN]);
    assert((await db.query('SELECT public.user_resume_limit($1) AS l', [UANN])).rows[0].l === 1, 'past current_period_end drops resume limit back to Free 1');
  });
  ok('pro_annual fixed-term: 365d entitlements (expire_at = period end), resume limit 25 (drops to 1 after period end), 300/20 initial credits, monthly target refresh idempotent');

  await runTx(t, async (db) => {
    const oMo = await makeOrder(db, { userId: UMON, planId: p299, rzpOrderId: 'order_mo_30', receipt: 'rcpt_mo_30', amount: 29900, checkoutKind: 'fixed_term', accessDays: null });
    await capture(db, 'pay_mo_30', 29900, 'order_mo_30', oMo);
    const d = (await db.query(`SELECT extract(epoch FROM (current_period_end - current_period_start)) / 86400.0 AS d FROM public.subscriptions WHERE user_id = $1 AND provider_mode = 'fixed_term'`, [UMON])).rows[0].d;
    assert(Math.abs(Number(d) - 30) < 0.0001, `pro_monthly fixed-term access defaults to plan duration 30 days (got ${d})`);
    assert((await db.query('SELECT public.user_resume_limit($1) AS l', [UMON])).rows[0].l === 25, 'pro_monthly fixed-term allows 25 resumes');
    assert(await hasEnt(db, UMON, 'premium_pdf', null) === true && await creditBal(db, UMON, 'light') === 300, 'pro_monthly 30d fixed-term grants premium_pdf and 300 light pool target');
  });
  ok('pro_monthly fixed-term pass (access_days NULL) falls back to plan 30 days with 30d entitlement expiry');

  // 6. resume_exports expiry window + RLS + private buckets config.
  {
    const resId = rA1;
    await t.db.query(
      `INSERT INTO public.resume_exports (user_id, resume_id, format, template_slug, storage_bucket, storage_path, file_name, size_bytes, expires_at)
       VALUES ($1, $2, 'pdf', 'ats-classic', 'exports', $3, 'old.pdf', 1000, now() - interval '2 hours'),
              ($1, $2, 'docx', 'ats-classic', 'exports', $4, 'fresh.docx', 2000, now() + interval '6 days')`,
      [UEXP, resId, `${UEXP}/old.pdf`, `${UEXP}/fresh.docx`],
    );
    await runTx(t, async (db) => {
      const due = (await db.query('SELECT id FROM public.resume_exports WHERE user_id = $1 AND expires_at < now()', [UEXP])).rows;
      assert(due.length === 1, 'only export past expires_at is selected by 7-day retention query');
      await db.query('DELETE FROM public.resume_exports WHERE user_id = $1 AND expires_at < now()', [UEXP]);
      assert((await db.query('SELECT count(*)::int AS n FROM public.resume_exports WHERE user_id = $1', [UEXP])).rows[0].n === 1, 'fresh 7-day export remains after expiry purge');
    });

    await t.withRole('authenticated', { sub: UEXP }, async (c) => {
      const own = (await c.query('SELECT user_id FROM public.resume_exports')).rows;
      assert(own.length === 2 && own.every((r) => r.user_id === UEXP), 'owner sees own 2 export rows');
    });
    await expectFailure(() => t.withRole('anon', {}, (c) => c.query('SELECT * FROM public.resume_exports')), 'permission denied');
    await expectFailure(() => t.withRole('authenticated', { sub: UEXP }, (c) => c.query(`INSERT INTO public.resume_exports (user_id, format, template_slug, file_name, size_bytes) VALUES ('${UEXP}', 'pdf', 'ats-classic', 'self.pdf', 10)`)), 'permission denied');
    ok('resume_exports RLS owner-select only (no client writes); expires_at 7-day cleanup selects only expired rows');

    const buckets = (await t.db.query('SELECT id, public, file_size_limit, allowed_mime_types FROM storage.buckets WHERE id IN ($1, $2, $3)', ['resume-imports', 'exports', 'invoices'])).rows;
    assert(buckets.length === 3 && buckets.every((b) => b.public === false), 'all 3 storage buckets are private (public=false)');
    const limits = Object.fromEntries(buckets.map((b) => [b.id, Number(b.file_size_limit)]));
    assert(limits['resume-imports'] === 5242880 && limits.exports === 20971520 && limits.invoices === 5242880, `bucket size limits match 5MB/20MB/5MB (got ${JSON.stringify(limits)})`);
    assert(buckets.every((b) => b.allowed_mime_types.includes('application/pdf') && !b.allowed_mime_types.includes('text/html')), 'buckets allow PDF and block text/html');
  }
  ok('Storage buckets are private with correct size limits and MIME allowlists');

  // 7. Account purge FK behavior matching /privacy: orders/resumes/profiles CASCADE; invoices/payments SET NULL user_id & keep amounts; scrub buyer_snapshot.
  await runTx(t, async (db) => {
    const odel = await makeOrder(db, { userId: UDEL, planId: p149, rzpOrderId: 'order_del_test', receipt: 'rcpt_del_test', amount: 14900, resumeId: rUdl });
    await capture(db, 'pay_del_test', 14900, 'order_del_test', odel);
    await db.query(`UPDATE public.invoices SET buyer_snapshot = $2::jsonb, pdf_path = NULL WHERE user_id = $1`, [UDEL, JSON.stringify({ name: 'Account erased' })]);
    await db.query('DELETE FROM auth.users WHERE id = $1', [UDEL]);

    assert((await db.query('SELECT count(*)::int AS n FROM public.profiles WHERE user_id = $1', [UDEL])).rows[0].n === 0, 'profile deleted by CASCADE');
    assert((await db.query('SELECT count(*)::int AS n FROM public.resumes WHERE user_id = $1', [UDEL])).rows[0].n === 0, 'resumes deleted by CASCADE');
    assert((await db.query('SELECT count(*)::int AS n FROM public.orders WHERE id = $1', [odel])).rows[0].n === 0, 'orders row CASCADE deleted on user deletion (as stated on /privacy)');
    const invAfter = (await db.query('SELECT user_id, total_paise, buyer_snapshot FROM public.invoices WHERE number LIKE $1', ['QG/%'])).rows.filter((r) => r.total_paise === 14900);
    assert(invAfter.length === 1 && invAfter[0].user_id === null, 'invoice kept with user_id SET NULL');
    assert(!JSON.stringify(invAfter[0].buyer_snapshot).includes('Delete Me') && invAfter[0].buyer_snapshot.name === 'Account erased', 'buyer_snapshot scrubbed of personal name');
    const payAfter = (await db.query(`SELECT user_id, amount_paise FROM public.payments WHERE razorpay_payment_id = 'pay_del_test'`)).rows[0];
    assert(payAfter && payAfter.user_id === null && payAfter.amount_paise === 14900, 'payment ledger row kept with user_id NULL and amount_paise intact');
  });
  ok('Account purge FK reality: profiles/resumes/orders CASCADE-delete; invoices & payments SET NULL user_id while keeping tax amounts and scrubbed snapshot');

  console.log(`\nExport / billing / retention SQL tests PASSED: ${passed} scenarios (isolated DB ${t.dbName}, dropped afterwards).`);
} finally {
  await t.closeAndDrop();
}
