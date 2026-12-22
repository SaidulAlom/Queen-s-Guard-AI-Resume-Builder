import fs from 'node:fs';
import { defineConfig } from '@playwright/test';

const port = Number(process.env.PLAYWRIGHT_PORT || 3100);
const baseURL = process.env.PLAYWRIGHT_BASE_URL || `http://127.0.0.1:${port}`;

// Pre-installed sandbox Chromium is rev 1247 (offline sandbox — do not download browsers at test time).
// Outside this sandbox (e.g. GitHub Actions after `playwright install chromium`), fall back to Playwright's browser.
const sandboxChromium = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || '/opt/playwright/browsers/chromium-1247/chrome-linux64/chrome';
const chromiumLaunch = {
  args: ['--no-sandbox', '--disable-dev-shm-usage'],
  ...(fs.existsSync(sandboxChromium) ? { executablePath: sandboxChromium } : {}),
};

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  timeout: 120_000,
  expect: { timeout: 15_000 },
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL,
    launchOptions: chromiumLaunch,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'off',
    navigationTimeout: 30_000,
  },
  projects: [
    {
      name: 'desktop',
      testMatch: /desktop\.spec\.ts$/,
      use: { viewport: { width: 1440, height: 960 } },
    },
    {
      name: 'mobile-360',
      testMatch: /mobile\.spec\.ts$/,
      use: {
        viewport: { width: 360, height: 800 },
        isMobile: true,
        hasTouch: true,
        deviceScaleFactor: 2,
      },
    },
  ],
  webServer: process.env.PLAYWRIGHT_SKIP_WEBSERVER
    ? undefined
    : {
        command: `PORT=${port} npm run start`,
        url: baseURL,
        reuseExistingServer: !process.env.CI,
        timeout: 180_000,
        env: {
          PORT: String(port),
          NEXT_PUBLIC_SITE_URL: baseURL,
        },
      },
});
