import { defineConfig, devices } from '@playwright/test';

/**
 * End-to-end tests across the staff web app (:3001), the patient app web preview (:8081) and the API (:4000).
 * Locally they reuse servers you already run (pnpm dev:api, dev:staff, dev:patient).
 * With E2E_START_SERVERS=1 (CI) Playwright starts them itself.
 */
const start = !!process.env.E2E_START_SERVERS;
const API = process.env.E2E_API_URL ?? 'http://localhost:4000';

export default defineConfig({
  testDir: './tests',
  outputDir: './test-results',
  reporter: [['list'], ['html', { outputFolder: './playwright-report', open: 'never' }]],
  globalSetup: './global-setup.ts',
  // Tests share one demo database, so they run one at a time.
  workers: 1,
  fullyParallel: false,
  timeout: 90_000,
  expect: { timeout: 15_000 },
  retries: process.env.CI ? 1 : 0,
  use: {
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    permissions: ['camera', 'microphone'],
    launchOptions: { args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] },
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: start
    ? [
        { command: 'pnpm --filter @wellmora/api start', url: `${API}/health`, timeout: 180_000, reuseExistingServer: true, env: { LOGIN_RATE_LIMIT: '500' } },
        { command: 'pnpm --filter @wellmora/staff dev', url: 'http://localhost:3001/login', timeout: 180_000, reuseExistingServer: true },
        { command: 'pnpm --filter @wellmora/patient web', url: 'http://localhost:8081', timeout: 240_000, reuseExistingServer: true, env: { CI: '1' } },
        { command: 'pnpm --filter @wellmora/site dev', url: 'http://localhost:4321', timeout: 120_000, reuseExistingServer: true },
      ]
    : undefined,
});
