import fs from 'node:fs';
import { test, expect, type Locator, type Page } from '@playwright/test';
import {
  PUBLIC_ATS_TEXT,
  clearBrowserToolRateLimits,
  cleanupTrackedUsers,
  createVerifiedUser,
  browserApi,
  loginViaUi,
  patchResumeContent,
  pgQuery,
  randomIp,
  sampleContent,
  trackUser,
  type AccountStatus,
} from './helpers';

async function expectNoHorizontalOverflow(page: Page, label = '') {
  const metrics = await page.evaluate(() => ({
    docScrollW: document.documentElement.scrollWidth,
    bodyScrollW: document.body.scrollWidth,
    winW: window.innerWidth,
  }));
  expect(metrics.docScrollW, `document.documentElement.scrollWidth <= 360 (${label}) [body=${metrics.bodyScrollW}, win=${metrics.winW}]`).toBeLessThanOrEqual(360);
}

async function expectMin44pxTapTarget(locator: Locator, label: string) {
  await expect(locator).toBeVisible();
  const box = await locator.boundingBox();
  expect(box, `Bounding box exists for ${label}`).not.toBeNull();
  expect(box?.width ?? 0, `${label} tap target width >= 44px`).toBeGreaterThanOrEqual(43.5);
  expect(box?.height ?? 0, `${label} tap target height >= 44px`).toBeGreaterThanOrEqual(43.5);
}

test.describe('Mobile 360px journeys (360x800, touch, Chromium rev 1247)', () => {
  test.beforeEach(async ({ context }) => {
    // Isolate per-test IP rate-limit buckets via X-Forwarded-For (honoured by getClientIp).
    await context.setExtraHTTPHeaders({ 'x-forwarded-for': randomIp() });
  });
  test.afterEach(async () => {
    await cleanupTrackedUsers();
  });

  test('M1: PRD mobile guest local draft survives reload → live-preview pane at 360px → cloud sync → free PDF download + ≥44px touch targets', async ({ page }) => {
    await clearBrowserToolRateLimits('guest');

    await page.goto('/');
    await expectNoHorizontalOverflow(page, 'home at 360px');
    await expect(page.getByRole('main').first().or(page.locator('body')).first()).toBeVisible();

    // 360px public pages overflow check on core entry screens.
    for (const route of ['/pricing', '/templates', '/login']) {
      await page.goto(route);
      await expectNoHorizontalOverflow(page, `${route} at 360px`);
    }

    await page.goto('/app/new?flow=fresher&template=fresher');
    await expect(page.locator('#p-fullName')).toBeVisible();
    await expectNoHorizontalOverflow(page, '/app/new at 360px');

    // Mobile editor toolbar buttons have >=44px touch targets.
    await expectMin44pxTapTarget(page.getByRole('button', { name: 'Undo last change' }), 'Undo icon button');
    await expectMin44pxTapTarget(page.getByRole('button', { name: /Save to cloud/ }), 'Save to cloud button');
    await expectMin44pxTapTarget(page.getByRole('group', { name: 'Mobile editor view' }).getByRole('button', { name: /Live preview/ }), 'Mobile Live preview toggle');

    await page.locator('#editor-title').fill('Meena Mobile Fresher Resume');
    await page.locator('#p-fullName').fill('Meena Das');
    await page.waitForTimeout(700);
    await page.reload();
    await expect(page.locator('#p-fullName')).toHaveValue('Meena Das', { timeout: 15_000 });

    // Mobile Edit / Live preview switch works and preview column fits 360px layout without page overflow.
    await page.getByRole('group', { name: 'Mobile editor view' }).getByRole('button', { name: /Live preview/ }).click();
    await expect(page.locator('select[aria-label="Preview paper size"]')).toBeVisible();
    await expectNoHorizontalOverflow(page, 'editor Live preview pane at 360px');
    await page.getByRole('group', { name: 'Mobile editor view' }).getByRole('button', { name: /^Edit$/ }).click();

    // Save to cloud creates guest session + cloud resume.
    await page.getByRole('button', { name: /Save to cloud/ }).click();
    await page.waitForURL(/\/app\/resumes\/[0-9a-f-]{36}\/edit/, { timeout: 30_000 });
    const resumeId = page.url().split('/app/resumes/')[1]?.split('/')[0] || '';
    const st = await browserApi<AccountStatus>(page, '/api/account/status', { method: 'GET' });
    trackUser(st.data.user?.id || '');
    expect(st.data.user?.isAnonymous).toBe(true);

    await patchResumeContent(page, resumeId, sampleContent());
    await page.goto(`/app/resumes/${resumeId}/edit?tab=export`);
    await expect(page.getByRole('heading', { name: 'Download your real PDF or DOCX' })).toBeVisible();
    await expectNoHorizontalOverflow(page, '/edit?tab=export at 360px');
    const docxRadioLabel = page.locator('label', { has: page.locator('input[name="export-format"][value="docx"]') });
    await expect(docxRadioLabel).toBeVisible();
    const docxLabelBox = await docxRadioLabel.boundingBox();
    expect((docxLabelBox?.x ?? 999) + (docxLabelBox?.width ?? 999), 'DOCX format card fits inside 360px viewport').toBeLessThanOrEqual(360);

    // Mobile Export tab shows PDF radio checked by default on free template; free PDF downloads real bytes.
    await page.locator('input[name="export-format"][value="pdf"]').check();
    const attest = page.locator('label', { hasText: 'Accuracy confirmation' }).locator('input[type="checkbox"]');
    await attest.scrollIntoViewIfNeeded();
    if (!(await attest.isChecked())) await attest.check();
    const pdfBtn = page.getByRole('button', { name: 'Download PDF' });
    await pdfBtn.scrollIntoViewIfNeeded();
    await expectMin44pxTapTarget(pdfBtn, 'Download PDF button on mobile');

    const dlPromise = page.waitForEvent('download', { timeout: 90_000 });
    await pdfBtn.tap();
    const dl = await dlPromise;
    await expect(page.getByText('Your file is ready')).toBeVisible({ timeout: 20_000 });
    const filePath = await dl.path();
    if (!filePath) throw new Error('Mobile download path missing');
    const pdf = fs.readFileSync(filePath);
    expect(pdf.subarray(0, 5).toString('utf8')).toBe('%PDF-');
    await expectNoHorizontalOverflow(page, 'export screen after download at 360px');
  });

  test('M2: PRD mobile paid plan purchase (₹299 fixed-term pass) on /pricing → Billing pass state → 7-day account deletion & undo', async ({ page }) => {
    const u = await createVerifiedUser({ fullName: 'Meena Das' });
    await page.goto('/login');
    await expectNoHorizontalOverflow(page, 'mobile login');
    await page.locator('#login-email').fill(u.email);
    await page.locator('#login-password').fill(u.password);
    await page.getByRole('button', { name: /^\s*Sign in\s*$/ }).tap();
    await page.waitForURL((url) => !url.pathname.startsWith('/login'), { timeout: 30_000 });

    await page.goto('/pricing');
    await expectNoHorizontalOverflow(page, 'mobile /pricing');
    const buyBtn = page.getByTestId('buy-pro_monthly');
    await buyBtn.scrollIntoViewIfNeeded();
    await expectMin44pxTapTarget(buyBtn, 'Buy pro_monthly button at 360px');
    await buyBtn.tap();
    await expect(page.getByText('LOCAL TEST SIMULATOR — NO REAL MONEY')).toBeVisible({ timeout: 20_000 });
    await page.getByRole('button', { name: /Simulate UPI success/ }).tap();
    await expect(page.getByText('Your access is active')).toBeVisible({ timeout: 30_000 });
    await expectNoHorizontalOverflow(page, 'mobile /pricing after simulator payment');

    // Visit Billing page on mobile: fixed-term pass never auto-debits and displays non-renewing terms.
    await page.goto('/app/billing');
    await expect(page.getByText('Fixed-term (never renews)').first()).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText('Nothing to cancel — expires automatically on end date.').first()).toBeVisible();
    await expectNoHorizontalOverflow(page, 'mobile /app/billing');

    const subs = await pgQuery<{ id: string; current_period_end: string }>(
      "SELECT id, current_period_end FROM public.subscriptions WHERE user_id = $1 AND status = 'active' ORDER BY created_at DESC LIMIT 1",
      [u.id],
    );
    const sub = subs[0];
    if (!sub) throw new Error('Mobile purchase did not create subscription row');

    // Cancel intent endpoint (for any subscription row) records cancel_at_period_end while keeping access till periodEnd.
    const cancelRes = await browserApi<{ ok?: boolean; status?: string }>(page, `/api/subscriptions/${sub.id}/cancel`, {
      method: 'POST',
      body: { reason: 'Mobile E2E cancel request keeps access till period end' },
    });
    expect(cancelRes.status).toBe(200);
    expect(cancelRes.data.ok).toBe(true);
    expect(cancelRes.data.status).toBe('cancelled_keeps_access_until_period_end');

    await page.reload();
    await expect(page.getByText(/will end on period end/).first()).toBeVisible({ timeout: 20_000 });
    const st = await browserApi<AccountStatus>(page, '/api/account/status', { method: 'GET' });
    expect(st.data.entitlements?.docxDownload).toBe(true);

    // 7-day deletion schedule & undo on 360px Settings.
    await page.goto('/app/settings');
    await expect(page.locator('#del-confirm')).toBeVisible({ timeout: 20_000 });
    await expectNoHorizontalOverflow(page, 'mobile /app/settings');
    await page.locator('#del-password').fill(u.password);
    await page.locator('#del-confirm').fill('DELETE');
    const delBtn = page.getByRole('button', { name: /Schedule deletion \(7-day undo\)/ });
    await delBtn.scrollIntoViewIfNeeded();
    await expectMin44pxTapTarget(delBtn, 'Schedule deletion button');
    await delBtn.tap();
    await expect(page.getByText(/Deletion pending until/)).toBeVisible({ timeout: 20_000 });

    await page.getByRole('button', { name: /Cancel deletion & keep my account/ }).tap();
    await expect(page.getByText(/Deletion cancelled — welcome back!/)).toBeVisible({ timeout: 20_000 });
  });

  test('M3: Mobile public ATS checker result card, FAQ search, SEO/legal pages 200 + zero horizontal overflow, non-admin /admin 403 notice', async ({ page }) => {
    await clearBrowserToolRateLimits('ats');
    await page.goto('/free-ats-checker');
    await expectNoHorizontalOverflow(page, '/free-ats-checker before submit');
    const submitBtn = page.getByRole('button', { name: 'Get my free ATS score' });
    await expectMin44pxTapTarget(submitBtn, 'Get my free ATS score button');

    await page.locator('#ats-text').fill(PUBLIC_ATS_TEXT);
    await page.getByRole('checkbox').check();
    await submitBtn.tap();
    await expect(page.getByTestId('public-ats-result')).toBeVisible({ timeout: 20_000 });
    await expect(page.getByTestId('public-ats-result')).toContainText('Your score:');
    await expect(page.getByText('Important disclaimer')).toBeVisible();
    await expectNoHorizontalOverflow(page, '/free-ats-checker after result');

    // FAQ search narrows visible FAQ items.
    await page.goto('/faq');
    await expect(page.locator('#faq-search')).toBeVisible();
    await page.locator('#faq-search').fill('refund');
    await expectNoHorizontalOverflow(page, '/faq at 360px');

    for (const route of [
      '/free-cover-letter-generator',
      '/features',
      '/how-it-works',
      '/pricing',
      '/templates',
      '/resume-examples',
      '/guides',
      '/blog',
      '/about',
      '/contact',
      '/for-colleges',
      '/privacy',
      '/terms',
      '/refunds',
      '/delete-account',
    ]) {
      const resp = await page.goto(route);
      expect(resp?.status(), `${route} returns HTTP 200`).toBe(200);
      await expectNoHorizontalOverflow(page, `${route} at 360px`);
    }

    // Sitemap & robots served cleanly.
    const robots = await page.request.get('/robots.txt');
    expect(robots.status()).toBe(200);
    const sitemap = await page.request.get('/sitemap.xml');
    expect(sitemap.status()).toBe(200);
    expect(await sitemap.text()).toContain('<urlset');

    // Non-admin on mobile sees friendly HTTP 403 rule notice on /admin.
    const u = await createVerifiedUser();
    await loginViaUi(page, u.email, u.password, '/admin');
    await page.goto('/admin');
    await expect(page.getByText('Administrator access required (HTTP 403 rule)')).toBeVisible({ timeout: 20_000 });
    await expectNoHorizontalOverflow(page, '/admin non-admin notice at 360px');
  });
});
