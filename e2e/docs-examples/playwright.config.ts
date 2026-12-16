/**
 * Playwright for the docs-examples suite (test plan mermaid-js/mermaid#9239, chapter 8).
 * Chromium by default; `--project firefox` or `webkit` for the others. Run with `pnpm exec
 * playwright test -c e2e/docs-examples/playwright.config.ts`, then `pnpm exec tsx
 * e2e/docs-examples/build-report.ts` for the report.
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
  // A large flowchart with its config render and screenshot can take more than the default.
  timeout: 60_000,
  reporter: [['list'], ['html', { outputFolder: 'playwright-report', open: 'never' }]],
  outputDir: 'test-results',
  use: { baseURL: `http://127.0.0.1:${port}`, deviceScaleFactor: 2 },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'], deviceScaleFactor: 2 } },
    { name: 'firefox', use: { ...devices['Desktop Firefox'] } },
    { name: 'webkit', use: { ...devices['Desktop Safari'], deviceScaleFactor: 2 } },
  ],
  webServer: {
    command: 'pnpm exec tsx e2e/docs-examples/server.ts',
    cwd: '../..',
    env: { MERMAID_DOCS_PORT: port },
    // The bundle is built on the first request for it: wait for it, not only for the page.
    url: `http://127.0.0.1:${port}/build/page.js`,
    timeout: 180_000,
    reuseExistingServer: !process.env.CI,
  },
});
