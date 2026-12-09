/**
 * Playwright for the dynamic-features comparison (mermaid-js/mermaid-v13#1636, section 3).
 * Chromium by default; `--project firefox` or `webkit` for the others. Run with
 * `pnpm exec playwright test -c e2e/dynamic-features/playwright.config.ts`, then
 * `pnpm exec tsx e2e/dynamic-features/build-report.ts`. `MERMAID_UNDER_TEST=<folder>` tests the
 * packages installed there instead of the source.
 */
import { defineConfig, devices } from '@playwright/test';
import { PORT } from './target.ts';

const port = String(PORT);

export default defineConfig({
  testDir: '.',
  testMatch: '*.spec.ts',
  fullyParallel: true,
  reporter: [['list'], ['html', { outputFolder: 'playwright-report', open: 'never' }]],
  outputDir: 'test-results',
  use: { baseURL: `http://127.0.0.1:${port}` },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'firefox', use: { ...devices['Desktop Firefox'] } },
    { name: 'webkit', use: { ...devices['Desktop Safari'] } },
  ],
  webServer: {
    command: 'pnpm exec tsx e2e/dynamic-features/server.ts',
    cwd: '../..',
    env: { MERMAID_DYNAMIC_FEATURES_PORT: port },
    url: `http://127.0.0.1:${port}/v13.html`,
    reuseExistingServer: !process.env.CI,
  },
});
