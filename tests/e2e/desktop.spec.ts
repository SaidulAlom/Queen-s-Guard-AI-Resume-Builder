import fs from 'node:fs';
import { test, expect, type Page } from '@playwright/test';
import {
  PUBLIC_ATS_TEXT,
  PUBLIC_JD_TEXT,
  clearBrowserToolRateLimits,
  cleanupTrackedUsers,
  createVerifiedUser,
  browserApi,
  freshTotpCode,
  loginViaUi,
  patchResumeContent,
  pgQuery,
  randomIp,
  sampleContent,
  sendSimCapturedWebhook,
  runAxeViolations,
  trackUser,
  type AccountStatus,
} from './helpers';

function mustResumeId(data: { resume?: { id?: string } }): string {
  const id = data.resume?.id;
  if (!id) throw new Error(`Expected resume.id in response, got: ${JSON.stringify(data)}`);
  return id;
}

async function expectPdfBytes(bytes: Buffer, label: string) {
  expect(bytes.subarray(0, 5).toString('utf8'), `${label} starts with %PDF-`).toBe('%PDF-');
  expect(bytes.byteLength, `${label} has non-trivial PDF size`).toBeGreaterThan(1000);
}

async function downloadFromExportControls(page: Page, format: 'pdf' | 'docx'): Promise<{ bytes: Buffer; fileName: string }> {
  const radio = page.locator(`input[name="export-format"][value="${format}"]`);
  await radio.check();
  const label = format.toUpperCase();
  await expect(page.getByRole('button', { name: `Download ${label}` })).toBeEnabled({ timeout: 20_000 });
  const downloadPromise = page.waitForEvent('download', { timeout: 90_000 });
  await page.getByRole('button', { name: `Download ${label}` }).click();
  const download = await downloadPromise;
  await expect(page.getByText('Your file is ready')).toBeVisible({ timeout: 20_000 });
  const p = await download.path();
  if (!p) throw new Error('Downloaded file has no path');
  const bytes = fs.readFileSync(p);
  const fileName = download.suggestedFilename();
  return { bytes, fileName };
}

test.describe('Desktop journeys (1440x960, Chromium rev 1247)', () => {
  test.beforeEach(async ({ context }) => {
    // Isolate per-test IP rate-limit buckets via X-Forwarded-For (honoured by getClientIp).
    await context.setExtraHTTPHeaders({ 'x-forwarded-for': randomIp() });
  });
  test.afterEach(async () => {
    await cleanupTrackedUsers();
  });

  test('D1: guest local draft survives reload → cloud sync → free PDF works & DOCX/Pro paywalled on server → email upgrade keeps same user ID and tops up to 15 credits', async ({ page }) => {
    await clearBrowserToolRateLimits('guest');

    // 1. Unauthenticated visitor types in /app/new — local IndexedDB/localStorage draft persists across reload.
    await page.goto('/app/new?flow=general&template=ats-classic');
    await expect(page.locator('#p-fullName')).toBeVisible();
    await page.locator('#editor-title').fill('Aarav Local Draft');
    await page.locator('#p-fullName').fill('Aarav Kalita');
    await page.waitForTimeout(700); // local draft persistence write

    await page.reload();
    await expect(page.locator('#p-fullName')).toHaveValue('Aarav Kalita', { timeout: 15_000 });

    // 2. One-click cloud sync creates an anonymous guest user (5 light credits) and saves the cloud resume.
    await page.getByRole('button', { name: /Save to cloud/ }).click();
    await page.waitForURL(/\/app\/resumes\/[0-9a-f-]{36}\/edit/, { timeout: 30_000 });
    const resumeId = page.url().split('/app/resumes/')[1]?.split('/')[0] || '';
    expect(resumeId.length).toBeGreaterThan(30);

    const stAfterCloud = await browserApi<AccountStatus>(page, '/api/account/status', { method: 'GET' });
    expect(stAfterCloud.status).toBe(200);
    const guestId = stAfterCloud.data.user?.id || '';
    trackUser(guestId);
    expect(stAfterCloud.data.user?.isAnonymous).toBe(true);
    expect(stAfterCloud.data.credits?.light).toBe(5);

    // Replace starter placeholder markers with real content via the normal resume save API, then open Export tab.
    await patchResumeContent(page, resumeId, sampleContent());
    await page.goto(`/app/resumes/${resumeId}/edit?tab=export`);
    await expect(page.getByRole('heading', { name: 'Download your real PDF or DOCX' })).toBeVisible();
    await expect(page.getByText(/placeholder marker/)).toHaveCount(0);

    // Server-side entitlement gate blocks DOCX for guests (never just a hidden button).
    const guestDocx = await browserApi<{ error?: { code?: string } }>(page, '/api/export', {
      method: 'POST',
      body: { kind: 'resume', resumeId, format: 'docx', paper: 'A4', attested: true },
    });
    expect(guestDocx.status).toBe(402);

    // DOCX paywall is also shown in ExportControls; switch to PDF and download a real PDF.
    await page.locator('input[name="export-format"][value="docx"]').check();
    await expect(page.getByText('Unlock DOCX downloads', { exact: true })).toBeVisible();
    await page.locator('input[name="export-format"][value="pdf"]').check();
    const attest = page.locator('label', { hasText: 'Accuracy confirmation' }).locator('input[type="checkbox"]');
    if (!(await attest.isChecked())) await attest.check();

    const { bytes, fileName } = await downloadFromExportControls(page, 'pdf');
    await expectPdfBytes(bytes, 'Guest free PDF');
    expect(fileName.includes('ats-classic')).toBe(true);

    // 3. Convert guest → verified email+password via GuestUpgradeCard on dashboard (same auth.users.id).
    await page.goto('/app');
    await expect(page.locator('#guest-up-email')).toBeVisible({ timeout: 20_000 });
    const upgradedEmail = `e2e-guest-${Date.now()}@example.test`;
    const upgradedPass = 'E2eUpgradePass!2026';
    await page.locator('#guest-up-email').fill(upgradedEmail);
    await page.locator('#guest-up-pass').fill(upgradedPass);
    await page.locator('label', { hasText: 'I am 18 or older' }).locator('input[type="checkbox"]').check();
    await page.getByRole('button', { name: 'Save my guest work permanently' }).click();
    await expect(page.getByText('Your guest resume is now protected by your email')).toBeVisible({ timeout: 45_000 });

    const stAfterUpgrade = await browserApi<AccountStatus>(page, '/api/account/status', { method: 'GET' });
    expect(stAfterUpgrade.data.user?.id).toBe(guestId);
    expect(stAfterUpgrade.data.user?.isAnonymous).toBe(false);
    expect(stAfterUpgrade.data.user?.email).toBe(upgradedEmail);
    expect(stAfterUpgrade.data.credits?.light).toBe(15); // 5 guest + 10 once, never reset or doubled to 20

    const list = await browserApi<{ resumes: Array<{ id: string }> }>(page, '/api/resumes', { method: 'GET' });
    expect(list.data.resumes.some((r) => r.id === resumeId)).toBe(true);

    // Also verify sign-in with the new password works in a fresh sign-in.
    await page.context().clearCookies();
    await page.goto('/login');
    await page.locator('#login-email').fill(upgradedEmail);
    await page.locator('#login-password').fill(upgradedPass);
    await page.getByRole('button', { name: /^\s*Sign in\s*$/ }).click();
    await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 30_000 });
  });

  test('D2: ₹149 premium_download purchase via /pricing simulator unlocks Pro PDF + DOCX, duplicate capture auto-refunds keeping unlock, post-download refund blocked', async ({ page, baseURL }) => {
    const origin = baseURL || 'http://127.0.0.1:3100';
    const u = await createVerifiedUser({ fullName: 'Priya Sarmah' });
    await loginViaUi(page, u.email, u.password, '/app');

    const created = await browserApi<{ resume?: { id?: string } }>(page, '/api/resumes', {
      method: 'POST',
      body: { title: 'Priya Software Engineer Resume', templateSlug: 'software-engineer', content: sampleContent() },
    });
    expect(created.status).toBe(201);
    const resumeId = mustResumeId(created.data);

    // Pre-purchase on Pro template: styled Pro PDF & DOCX locked, free basic PDF fallback allowed.
    await page.goto(`/app/resumes/${resumeId}/edit?tab=export`);
    await expect(page.getByRole('heading', { name: 'Download your real PDF or DOCX' })).toBeVisible();
    await expect(page.getByText('Unlock Pro template PDFs', { exact: true })).toBeVisible({ timeout: 15_000 });
    await page.getByRole('button', { name: 'Use free basic PDF instead' }).click();
    const attest = page.locator('label', { hasText: 'Accuracy confirmation' }).locator('input[type="checkbox"]');
    if (!(await attest.isChecked())) await attest.check();
    const basicDlPromise = page.waitForEvent('download', { timeout: 90_000 });
    await page.getByRole('button', { name: 'Download PDF' }).click();
    const basicDl = await basicDlPromise;
    const basicPath = await basicDl.path();
    if (!basicPath) throw new Error('Basic fallback download path missing');
    await expectPdfBytes(fs.readFileSync(basicPath), 'Free basic fallback PDF');

    // Buy ₹149 premium_download from /pricing UI (real DB order + HMAC simulator webhook pipeline).
    await page.goto(`/pricing?resumeId=${resumeId}`);
    const pick = page.locator('#resume-for-premium_download');
    if (await pick.count()) await pick.selectOption(resumeId);
    await page.getByTestId('buy-premium_download').click();
    await expect(page.getByText('LOCAL TEST SIMULATOR — NO REAL MONEY')).toBeVisible({ timeout: 20_000 });
    await page.getByRole('button', { name: /Simulate UPI success/ }).click();
    await expect(page.getByText('Your access is active')).toBeVisible({ timeout: 30_000 });
    await expect(page.getByText(/TEST PAYMENT SUCCESSFUL/)).toBeVisible();

    const orders = await pgQuery<{ id: string; status: string; amount_paise: number; razorpay_order_id: string }>(
      "SELECT id, status, amount_paise, razorpay_order_id FROM public.orders WHERE user_id = $1 AND status = 'paid' ORDER BY created_at DESC LIMIT 1",
      [u.id],
    );
    const order = orders[0];
    if (!order) throw new Error('Paid order row not found');
    expect(order.amount_paise).toBe(14900);
    expect(order.razorpay_order_id.startsWith('order_SIM_')).toBe(true);

    const invoices = await pgQuery<{ is_test: boolean; gst_paise: number; total_paise: number }>(
      'SELECT is_test, gst_paise, total_paise FROM public.invoices WHERE user_id = $1',
      [u.id],
    );
    expect(invoices.length).toBeGreaterThanOrEqual(1);
    expect(invoices[0]?.is_test).toBe(true);
    expect(invoices[0]?.gst_paise).toBe(0); // gstRegistered:false locally — no GST itemised

    // Now Pro styled PDF and DOCX unlock on the purchased resume.
    await page.goto(`/app/resumes/${resumeId}/edit?tab=export`);
    await page.locator('input[name="export-format"][value="docx"]').check();
    await expect(page.getByText('Unlock DOCX downloads', { exact: true })).toHaveCount(0);
    const attest2 = page.locator('label', { hasText: 'Accuracy confirmation' }).locator('input[type="checkbox"]');
    if (!(await attest2.isChecked())) await attest2.check();

    const proPdf = await downloadFromExportControls(page, 'pdf');
    await expectPdfBytes(proPdf.bytes, 'Unlocked Pro PDF');
    expect(proPdf.fileName.includes('software-engineer')).toBe(true);

    const docx = await downloadFromExportControls(page, 'docx');
    expect(docx.fileName.endsWith('.docx')).toBe(true);
    expect(docx.bytes.subarray(0, 2).toString('utf8')).toBe('PK'); // DOCX is a real ZIP/OOXML file

    // Simulate a second captured payment on the SAME Razorpay order → inline auto-refund of extra charge only.
    const dup = await sendSimCapturedWebhook(origin, order.razorpay_order_id, 14900);
    expect(dup.status, JSON.stringify(dup.data)).toBe(200);
    expect(dup.data.handled).toBe(true);
    expect(dup.data.detail).toBe('duplicate_charge_auto_refunded_original_kept');

    const payRows = await pgQuery<{ status: string; refunded_amount_paise: number }>(
      'SELECT status, refunded_amount_paise FROM public.payments WHERE razorpay_payment_id = $1',
      [dup.payRzpId],
    );
    expect(payRows[0]?.status).toBe('refunded');
    expect(payRows[0]?.refunded_amount_paise).toBe(14900);

    const refRows = await pgQuery<{ status: string; auto_approved: boolean; amount_paise: number }>(
      'SELECT r.status, r.auto_approved, r.amount_paise FROM public.refunds r JOIN public.payments p ON p.id = r.payment_id WHERE p.razorpay_payment_id = $1',
      [dup.payRzpId],
    );
    expect(refRows.length).toBe(1);
    expect(refRows[0]?.status).toBe('processed');
    expect(refRows[0]?.auto_approved).toBe(true);
    expect(refRows[0]?.amount_paise).toBe(14900);

    // Inline runner succeeded → no duplicate retry job left queued for that payment.
    const retryJobs = await pgQuery<{ count: string }>(
      "SELECT count(*)::text AS count FROM public.jobs WHERE type = 'auto_refund_payment' AND payload->>'paymentId' IN (SELECT id::text FROM public.payments WHERE razorpay_payment_id = $1)",
      [dup.payRzpId],
    );
    expect(retryJobs[0]?.count).toBe('0');

    // Original order + entitlements remain intact after duplicate refund.
    const afterOrder = await pgQuery<{ status: string }>('SELECT status FROM public.orders WHERE id = $1', [order.id]);
    expect(afterOrder[0]?.status).toBe('paid');
    const entAfter = await browserApi<AccountStatus>(page, `/api/account/status?resumeId=${resumeId}`, { method: 'GET' });
    expect(entAfter.data.entitlements?.docxDownload).toBe(true);

    // Claiming the original non-duplicate payment as 'duplicate' is rejected (422 NOT_A_DUPLICATE_CHARGE).
    const origPay = await pgQuery<{ id: string }>(
      "SELECT id FROM public.payments WHERE order_id = $1 AND status = 'captured' ORDER BY created_at ASC LIMIT 1",
      [order.id],
    );
    const origPayId = origPay[0]?.id || '';
    const fakeDup = await browserApi<{ error?: { code?: string } }>(page, '/api/refunds/request', {
      method: 'POST',
      body: { paymentId: origPayId, reasonType: 'duplicate', reason: 'Trying to label my original purchase as a duplicate charge.' },
    });
    expect(fakeDup.status).toBe(422);
    expect(fakeDup.data.error?.code).toBe('NOT_A_DUPLICATE_CHARGE');

    // Post-download 'nothing_downloaded' self-refund is also rejected because files were downloaded.
    const postDlRefund = await browserApi<{ error?: { code?: string } }>(page, '/api/refunds/request', {
      method: 'POST',
      body: { paymentId: origPayId, reasonType: 'nothing_downloaded', reason: 'Requesting refund under nothing downloaded despite files downloaded.' },
    });
    expect(postDlRefund.status).toBe(422);
    expect(postDlRefund.data.error?.code).toBe('DOWNLOADED_OUTSIDE_AUTO_RULE');
  });

  test('D3: pro_monthly fixed-term pass via API + simulator-complete, cancel keeps access until periodEnd, technical-failure refund enters admin review', async ({ page }) => {
    const u = await createVerifiedUser();
    await loginViaUi(page, u.email, u.password, '/app');

    const idem = `e2e-pro-${u.id.slice(0, 8)}-${Date.now()}`;
    const subOrder = await browserApi<{
      orderId?: string;
      razorpayOrderId?: string;
      mode?: string;
      amountPaise?: number;
      gatewayMode?: string;
      error?: { code?: string };
    }>(page, '/api/checkout/subscription', {
      method: 'POST',
      body: { productCode: 'pro_monthly' },
      headers: { 'Idempotency-Key': idem },
    });
    expect(subOrder.status, JSON.stringify(subOrder.data)).toBe(201);
    expect(subOrder.data.mode).toBe('fixed_term_pass');
    expect(subOrder.data.amountPaise).toBe(29900);
    const orderDbId = subOrder.data.orderId || '';

    // Idempotency-Key replay returns the exact same order without creating a second order.
    const replay = await browserApi<{ orderId?: string }>(page, '/api/checkout/subscription', {
      method: 'POST',
      body: { productCode: 'pro_monthly' },
      headers: { 'Idempotency-Key': idem },
    });
    expect(replay.status).toBe(201);
    expect(replay.data.orderId).toBe(orderDbId);

    const sim = await browserApi<{ status?: string }>(page, '/api/checkout/simulator-complete', {
      method: 'POST',
      body: { orderId: orderDbId, scenario: 'success' },
    });
    expect(sim.status).toBe(200);

    const subs = await pgQuery<{ id: string; status: string; provider_mode: string; current_period_end: string; cancel_at_period_end: boolean }>(
      'SELECT id, status, provider_mode, current_period_end, cancel_at_period_end FROM public.subscriptions WHERE user_id = $1 ORDER BY created_at DESC LIMIT 1',
      [u.id],
    );
    const sub = subs[0];
    if (!sub) throw new Error('Subscription row not created');
    expect(sub.provider_mode).toBe('fixed_term');
    expect(sub.status).toBe('active');
    const daysUntilEnd = (new Date(sub.current_period_end).getTime() - Date.now()) / 86_400_000;
    expect(daysUntilEnd).toBeGreaterThan(29);
    expect(daysUntilEnd).toBeLessThan(31);

    // Fixed-term pass grants account-level Pro PDF / DOCX entitlements.
    const st1 = await browserApi<AccountStatus>(page, '/api/account/status', { method: 'GET' });
    expect(st1.data.entitlements?.docxDownload).toBe(true);
    expect(st1.data.entitlements?.premiumPdf).toBe(true);

    // Cancel via the subscription cancel endpoint — access continues until current_period_end.
    const cancelRes = await browserApi<{ ok?: boolean; periodEnd?: string }>(page, `/api/subscriptions/${sub.id}/cancel`, {
      method: 'POST',
      body: { reason: 'E2E verifying cancellation keeps access until period end' },
    });
    expect(cancelRes.status).toBe(200);
    expect(cancelRes.data.ok).toBe(true);

    const subAfter = await pgQuery<{ cancel_at_period_end: boolean; status: string; current_period_end: string }>(
      'SELECT cancel_at_period_end, status, current_period_end FROM public.subscriptions WHERE id = $1',
      [sub.id],
    );
    expect(subAfter[0]?.cancel_at_period_end).toBe(true);
    expect(subAfter[0]?.status).toBe('active');
    expect(Math.abs(new Date(String(subAfter[0]?.current_period_end)).getTime() - new Date(sub.current_period_end).getTime())).toBeLessThan(2000);

    const stAfterCancel = await browserApi<AccountStatus>(page, '/api/account/status', { method: 'GET' });
    expect(stAfterCancel.data.entitlements?.docxDownload).toBe(true);

    // Billing page reflects non-auto-renewing fixed-term pass.
    await page.goto('/app/billing');
    await expect(page.getByText('Fixed-term (never renews)').first()).toBeVisible({ timeout: 20_000 });

    // Technical-failure refund request goes to manual review (never auto-refunded silently) with a support ticket.
    const pays = await pgQuery<{ id: string }>("SELECT id FROM public.payments WHERE user_id = $1 AND status = 'captured' LIMIT 1", [u.id]);
    const techRefund = await browserApi<{ outcome?: string; ticketId?: string | null }>(page, '/api/refunds/request', {
      method: 'POST',
      body: {
        paymentId: pays[0]?.id || '',
        reasonType: 'technical_failure',
        reason: 'E2E simulated PDF builder crash on my office laptop during final export step.',
      },
    });
    expect(techRefund.status).toBe(201);
    expect(techRefund.data.outcome).toBe('manual_review');
    expect(Boolean(techRefund.data.ticketId)).toBe(true);

    const audits = await pgQuery<{ count: string }>(
      "SELECT count(*)::text AS count FROM public.audit_logs WHERE actor_id = $1 AND action = 'refund_requested_manual_review'",
      [u.id],
    );
    expect(Number(audits[0]?.count)).toBeGreaterThanOrEqual(1);
  });

  test('D4: Public ATS & cover letter guest vs signed-in access, 1/day 429 limits, CSRF, 6 MVP + 9 inactive templates, security headers', async ({ page, request, baseURL }) => {
    const origin = baseURL || 'http://127.0.0.1:3100';

    // Templates page clearly separates 6 active MVP layouts from 9 post-MVP inactive ones.
    await page.goto('/templates');
    await expect(page.getByRole('heading', { name: 'MVP lineup — 6 templates active now' })).toBeVisible();
    await expect(page.locator('[data-testid^="template-card-"]')).toHaveCount(6);
    await expect(page.getByRole('heading', { name: 'Additional 9 catalogue designs — inactive by default for MVP' })).toBeVisible();
    const inactiveTpl = await pgQuery<{ slug: string }>('SELECT slug FROM public.resume_templates WHERE active = false ORDER BY sort_order ASC LIMIT 1');
    expect(inactiveTpl[0]?.slug).toBeTruthy();

    // Security headers on private paths & CSRF origin rejection on API mutations.
    const appRes = await request.get('/login', { headers: { Origin: origin } });
    expect(appRes.status()).toBe(200);
    expect(appRes.headers()['x-frame-options']).toBe('DENY');
    expect(appRes.headers()['content-security-policy'] || '').toContain('nonce-');

    const csrfRes = await request.post('/api/public/ats-check', {
      headers: { Origin: 'https://attacker.example.org', 'Content-Type': 'application/json' },
      data: { resumeText: PUBLIC_ATS_TEXT, consent: true },
    });
    expect(csrfRes.status()).toBe(403);

    // Public ATS via Node request with explicit X-Forwarded-For — verify response contract and distinct IP buckets.
    const ip1 = randomIp();
    const apiAts1 = await request.post('/api/public/ats-check', {
      headers: { Origin: origin, 'x-forwarded-for': ip1 },
      data: { resumeText: PUBLIC_ATS_TEXT, jd: PUBLIC_JD_TEXT, consent: true },
    });
    expect(apiAts1.status()).toBe(200);
    const body1 = await apiAts1.json();
    expect(typeof body1.score).toBe('number');
    expect(body1.aiUsed).toBe(false);
    expect(Array.isArray(body1.topFixes)).toBe(true);
    expect(String(body1.disclaimer || '').length).toBeGreaterThan(10);

    const apiAtsAgain = await request.post('/api/public/ats-check', {
      headers: { Origin: origin, 'x-forwarded-for': ip1 },
      data: { resumeText: PUBLIC_ATS_TEXT, jd: PUBLIC_JD_TEXT, consent: true },
    });
    expect(apiAtsAgain.status()).toBe(429);

    const apiAtsOtherIp = await request.post('/api/public/ats-check', {
      headers: { Origin: origin, 'x-forwarded-for': randomIp() },
      data: { resumeText: PUBLIC_ATS_TEXT, consent: true },
    });
    expect(apiAtsOtherIp.status()).toBe(200);

    // Public ATS in real browser UI (browser bucket is 'unknown' IP — clear only public_ats_1day rows first).
    await clearBrowserToolRateLimits('ats');
    await page.goto('/free-ats-checker');
    await page.locator('#ats-text').fill(PUBLIC_ATS_TEXT);
    await page.locator('#ats-jd').fill(PUBLIC_JD_TEXT);
    await page.getByRole('checkbox').check();
    await page.getByRole('button', { name: 'Get my free ATS score' }).click();
    await expect(page.getByTestId('public-ats-result')).toBeVisible({ timeout: 20_000 });
    await expect(page.getByTestId('public-ats-result')).toContainText('Your score:');
    await expect(page.getByText('Important disclaimer')).toBeVisible();

    // Second browser submit hits 1/day rate limit in UI.
    await page.getByRole('button', { name: 'Get my free ATS score' }).click();
    await expect(page.getByText('Could not complete check')).toBeVisible({ timeout: 15_000 });

    // Public cover letter: guest sees preview + lock text, NOT full text; signed-in non-anon sees full text.
    await clearBrowserToolRateLimits('cl');
    await page.goto('/free-cover-letter-generator');
    await page.locator('#cl-fullname').fill('Aarav Kalita');
    await page.locator('#cl-jobrole').fill('Operations Executive');
    await page.locator('#cl-comp').fill('Brahmaputra Logistics Pvt Ltd');
    await page.locator('#cl-workrole').fill('Operations Associate');
    await page.locator('#cl-workco').fill('Brahmaputra Traders');
    await page.locator('#cl-skills').fill('Excel, SQL, Inventory Reconciliation');
    await page.locator('#cl-high').fill('Reduced invoice mismatches by 30 percent through daily Excel reconciliation checklists');
    await page.getByRole('button', { name: /Build my letter/ }).click();
    await expect(page.getByTestId('public-cl-result')).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText('Rule-based · 0 credits', { exact: true })).toBeVisible();
    await expect(page.getByText('Rest of your letter is locked on this free public page')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Copy full text' })).toHaveCount(0);

    // Sign in as verified non-anon user and generate on a fresh browser network bucket.
    await clearBrowserToolRateLimits('cl');
    const u = await createVerifiedUser();
    await loginViaUi(page, u.email, u.password, '/free-cover-letter-generator');
    // Post-MVP inactive template slugs are rejected server-side (not just hidden in UI).
    const inactiveRes = await browserApi<{ error?: { code?: string } }>(page, '/api/resumes', {
      method: 'POST',
      body: { title: 'Inactive template attempt', templateSlug: inactiveTpl[0]?.slug || 'inactive' },
    });
    expect(inactiveRes.status).toBe(422);
    expect(inactiveRes.data.error?.code).toBe('TEMPLATE_UNAVAILABLE');
    await expect(page.locator('#cl-fullname')).toBeVisible();
    // Ensure fields persist or refill after full page load.
    await page.locator('#cl-fullname').fill('Aarav Kalita');
    await page.locator('#cl-jobrole').fill('Operations Executive');
    await page.locator('#cl-comp').fill('Brahmaputra Logistics Pvt Ltd');
    await page.locator('#cl-workrole').fill('Operations Associate');
    await page.locator('#cl-workco').fill('Brahmaputra Traders');
    await page.locator('#cl-high').fill('Reduced invoice mismatches by 30 percent through daily Excel reconciliation checklists');
    await page.getByRole('button', { name: /Build my letter/ }).click();
    await expect(page.getByTestId('public-cl-result')).toBeVisible({ timeout: 20_000 });
    await expect(page.getByRole('button', { name: 'Copy full text' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Download .txt' })).toBeVisible();
    await expect(page.getByText('Rest of your letter is locked on this free public page')).toHaveCount(0);

    // Public ATS check via real file upload (PDF generated by our own export flow or tiny invalid magic test).
    const badFile = await request.post('/api/public/ats-check', {
      headers: { Origin: origin },
      multipart: {
        consent: 'true',
        resumeText: PUBLIC_ATS_TEXT,
        file: { name: 'fake.pdf', mimeType: 'application/pdf', buffer: Buffer.from('not a real pdf binary content') },
      },
    });
    // Multipart with XFF not set uses 'unknown' bucket (already used in browser) OR magic-byte 422 before rate-limit check — assert never 200 without consuming real value:
    expect([422, 429]).toContain(badFile.status());
  });

  test('D5: 7-day account deletion schedule + undo via /app/settings UI, deletion_pending stored in DB without hard-deleting auth user', async ({ page }) => {
    const u = await createVerifiedUser();
    await loginViaUi(page, u.email, u.password, '/app/settings');
    await expect(page.locator('#del-confirm')).toBeVisible({ timeout: 20_000 });

    await page.locator('#del-password').fill(u.password);
    await page.locator('#del-confirm').fill('DELETE');
    await page.getByRole('button', { name: /Schedule deletion \(7-day undo\)/ }).click();
    await expect(page.getByText(/Account deletion scheduled in 7 days/)).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText(/Deletion pending until/)).toBeVisible({ timeout: 20_000 });

    const pRows = await pgQuery<{ status: string; scheduled_deletion_at: string }>(
      'SELECT status, scheduled_deletion_at FROM public.profiles WHERE user_id = $1',
      [u.id],
    );
    expect(pRows[0]?.status).toBe('deletion_pending');
    const daysOut = (new Date(String(pRows[0]?.scheduled_deletion_at)).getTime() - Date.now()) / 86_400_000;
    expect(daysOut).toBeGreaterThan(6.5);
    expect(daysOut).toBeLessThan(7.5);

    // Auth account still exists during 7-day grace window.
    const authCount = await pgQuery<{ count: string }>('SELECT count(*)::text AS count FROM auth.users WHERE id = $1', [u.id]);
    expect(authCount[0]?.count).toBe('1');

    // Undo via UI button.
    await page.getByRole('button', { name: /Cancel deletion & keep my account/ }).click();
    await expect(page.getByText(/Deletion cancelled — welcome back!/)).toBeVisible({ timeout: 20_000 });
    await page.reload();
    await expect(page.getByText(/Deletion pending until/)).toHaveCount(0);

    const pAfter = await pgQuery<{ status: string; scheduled_deletion_at: string | null }>(
      'SELECT status, scheduled_deletion_at FROM public.profiles WHERE user_id = $1',
      [u.id],
    );
    expect(pAfter[0]?.status).toBe('active');
    expect(pAfter[0]?.scheduled_deletion_at).toBeNull();
  });

  test('D6: /admin denied to non-admin, AAL1 admin held at MFA gate, real TOTP enrol+verify grants AAL2 admin & audited action', async ({ page, baseURL }) => {
    const origin = baseURL || 'http://127.0.0.1:3100';

    // 1. Non-admin signed-in user sees 403 rule notice on /admin and API refuses write.
    const normalUser = await createVerifiedUser({ fullName: 'Regular Job Seeker' });
    await loginViaUi(page, normalUser.email, normalUser.password, '/app');
    await page.goto('/admin');
    await expect(page.getByText('Administrator access required (HTTP 403 rule)')).toBeVisible();
    const nonAdminApi = await browserApi<{ error?: { code?: string; message?: string } }>(page, '/api/admin/actions', {
      method: 'POST',
      body: { action: 'credits.grant', userId: normalUser.id, pool: 'light', amount: 1, reason: 'Non-admin privilege escalation attempt' },
    });
    expect(nonAdminApi.status).toBe(403);

    // 2. Database-promoted admin at aal1 is held at MFA gate.
    const adminUser = await createVerifiedUser({ fullName: 'E2E Site Admin' });
    await pgQuery("INSERT INTO public.user_roles (user_id, role) VALUES ($1, 'admin') ON CONFLICT (user_id, role) DO NOTHING", [adminUser.id]);

    await page.context().clearCookies();
    await loginViaUi(page, adminUser.email, adminUser.password, '/admin');
    await expect(page.getByText('Two-factor authentication (aal2) required for admin')).toBeVisible({ timeout: 20_000 });

    // Verify admin mutation API also refuses AAL1 session (even with proper CSRF Origin).
    const aal1Res = await page.request.post(`${origin}/api/admin/actions`, {
      headers: { Origin: origin, 'Content-Type': 'application/json' },
      data: { action: 'credits.grant', userId: adminUser.id, pool: 'light', amount: 3, reason: 'Should fail at AAL1' },
    });
    expect([401, 403]).toContain(aal1Res.status());

    // Click through to /admin/mfa via real link, enrol TOTP and verify with RFC 6238 code.
    await page.getByRole('link', { name: 'Set up or verify 2FA to continue' }).click();
    await page.waitForURL('**/admin/mfa');
    await page.getByRole('button', { name: 'Add another authenticator app' }).click();
    await expect(page.locator('#mfa-code-enroll')).toBeVisible({ timeout: 20_000 });

    const secretLocator = page.locator('p', { hasText: 'Manual secret key:' }).locator('code');
    const secret = (await secretLocator.innerText()).trim();
    expect(secret.length).toBeGreaterThan(10);
    const code = await freshTotpCode(secret);
    await page.locator('#mfa-code-enroll').fill(code);
    await page.getByRole('button', { name: /Verify & activate 2FA/ }).click();
    await expect(page.getByText('Two-factor verification succeeded — your session is now AAL2.')).toBeVisible({ timeout: 30_000 });

    await page.waitForURL((u) => u.pathname === '/admin' && u.search === '', { timeout: 30_000 });
    await expect(page.getByText('MFA aal2 verified')).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText('Net live revenue (excludes simulator)')).toBeVisible();

    // AAL2 admin mutation works AND writes a mandatory audit_logs row.
    const grant = await browserApi<{ ok?: boolean; balance?: number; message?: string }>(page, '/api/admin/actions', {
      method: 'POST',
      body: { action: 'credits.grant', userId: adminUser.id, pool: 'light', amount: 3, reason: 'E2E AAL2 admin audited credit grant test' },
    });
    expect(grant.status, JSON.stringify(grant.data)).toBe(200);
    expect(grant.data.ok).toBe(true);

    const logRows = await pgQuery<{ action: string }>(
      "SELECT action FROM public.audit_logs WHERE action = 'admin_grant_credits' AND actor_id = $1 ORDER BY created_at DESC LIMIT 1",
      [adminUser.id],
    );
    expect(logRows.length).toBe(1);
  });

  test('D7: Phase 8 accessibility — real axe-core WCAG 2.1 A/AA scans (0 violations) on 9 routes + keyboard navigation & section switching', async ({ browser }) => {
    // Dedicated context with bypassCSP only so axe.min.js can be injected locally as a test tool;
    // all other tests run under the app CSP enforced (CSP nonce header separately asserted in D4).
    const ctx = await browser.newContext({
      viewport: { width: 1440, height: 960 },
      bypassCSP: true,
      extraHTTPHeaders: { 'x-forwarded-for': randomIp() },
    });
    try {
      const p = await ctx.newPage();
      const routes = [
        '/',
        '/pricing',
        '/login',
        '/signup',
        '/templates',
        '/free-ats-checker',
        '/free-cover-letter-generator',
        '/faq',
        '/app/new',
      ];
      for (const route of routes) {
        const resp = await p.goto(route, { waitUntil: 'domcontentloaded' });
        expect(resp?.status(), `${route} returns 200`).toBe(200);
        await p.waitForTimeout(500);
        const violations = await runAxeViolations(p);
        expect(violations, `axe WCAG 2.1 A/AA violations on ${route}`).toEqual([]);
        const sw = await p.evaluate(() => document.documentElement.scrollWidth);
        expect(sw, `${route} no horizontal overflow at 1440px`).toBeLessThanOrEqual(1440);
      }

      // Keyboard-only flow on public page: Tab reaches visible interactive controls.
      await p.goto('/login');
      let reachedInteractive = false;
      for (let i = 0; i < 12; i++) {
        await p.keyboard.press('Tab');
        const info = await p.evaluate(() => {
          const el = document.activeElement as HTMLElement | null;
          if (!el || el === document.body) return { ok: false, tag: '' };
          const r = el.getBoundingClientRect();
          const tag = el.tagName;
          const interactive = tag === 'A' || tag === 'BUTTON' || tag === 'INPUT' || el.getAttribute('role') === 'button';
          return { ok: interactive && r.width > 0 && r.height > 0, tag };
        });
        if (info.ok) { reachedInteractive = true; break; }
      }
      expect(reachedInteractive).toBe(true);

      // Keyboard activation of editor section toggle group switches panel and aria-pressed state.
      await p.goto('/app/new?flow=general&template=ats-classic');
      const exportBtn = p.getByRole('group', { name: 'Editor sections' }).getByRole('button', { name: 'Export', exact: true });
      await exportBtn.focus();
      await p.keyboard.press('Enter');
      await expect(exportBtn).toHaveAttribute('aria-pressed', 'true');
      await expect(p.getByRole('heading', { name: 'Download your real PDF or DOCX' })).toBeVisible();

      const editorAxe = await runAxeViolations(p);
      expect(editorAxe).toEqual([]);
    } finally {
      await ctx.close();
    }
  });
});
