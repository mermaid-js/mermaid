/**
 * Playwright for the optional-plugins suite (mermaid-js/mermaid-v13#1636). Chromium by
 * default; `--project firefox` or `webkit` for the others. Run with `pnpm exec playwright
 * test -c e2e/plugins-absent/playwright.config.ts`, then `pnpm exec tsx
 * e2e/plugins-absent/build-report.ts` for the report.
 */
import { defineConfig, devices } from '@playwright/test';
import { PORT } from './target.ts';

// `MERMAID_UNDER_TEST=<folder>` tests the packages installed there instead of the source
// (`target.ts`); each target has its own port, so a running server of the other is not reused.
const port = String(PORT);

export default defineConfig({
  testDir: '.',
  testMatch: '*.spec.ts',
  fullyParallel: true,
  reporter: [['list'], ['html', { outputFolder: 'playwright-report', open: 'never' }]],
  outputDir: 'test-results',
  use: { baseURL: `http://127.0.0.1:${port}`, deviceScaleFactor: 2 },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'], deviceScaleFactor: 2 } },
    { name: 'firefox', use: { ...devices['Desktop Firefox'] } },
    { name: 'webkit', use: { ...devices['Desktop Safari'], deviceScaleFactor: 2 } },
  ],
  webServer: {
    command: 'pnpm exec tsx e2e/plugins-absent/server.ts',
    cwd: '../..',
    env: { MERMAID_PLUGINS_PORT: port },
    url: `http://127.0.0.1:${port}/index.html`,
    reuseExistingServer: !process.env.CI,
  },
});
