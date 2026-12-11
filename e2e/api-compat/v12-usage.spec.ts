/**
 * mermaid-js/mermaid-v13#1636, section 4: "`initialize`, `run`, `render`, `parse`,
 * `detectType` as used in v12". Each scenario of `scenarios.ts` runs in a fresh page with v12
 * (conformance's `mermaid-v12` bundle, as a v12 page loads it) and in a fresh page with v13
 * (the source, or the `mermaid` installed in `MERMAID_UNDER_TEST`). The two results must be the
 * same, unless the scenario names the difference as intended.
 *
 * Results go to `report/data/<browser>/` (or `report-<version>/…`) for `build-report.ts`.
 */
import { isDeepStrictEqual } from 'node:util';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Browser } from '@playwright/test';
import { SCENARIOS, type Scenario } from './scenarios.ts';
import { REPORT, TARGET_LABEL } from './target.ts';

// Conformance's `mermaid-v12` dependency, read by path: the repository root does not list it.
const V12_DIR = join(import.meta.dirname, '../../packages/conformance/node_modules/mermaid-v12');
const V12_BUNDLE = join(V12_DIR, 'dist', 'mermaid.min.js');
const V12_VERSION = (
  JSON.parse(readFileSync(join(V12_DIR, 'package.json'), 'utf8')) as { version: string }
).version;

/** What one side did: the scenario's description, or the error it threw. */
interface Outcome {
  readonly value?: unknown;
  readonly threw?: string;
  /** Page errors and console errors while the scenario ran. */
  readonly errors: readonly string[];
}

async function runOn(browser: Browser, path: string, s: Scenario): Promise<Outcome> {
  const context = await browser.newContext();
  const page = await context.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  await page.route('**/v12/mermaid.min.js', (route) => route.fulfill({ path: V12_BUNDLE }));
  await page.goto(path);
  await page.waitForFunction(() => window.pageReady === true);
  try {
    const value = await page.evaluate(s.run);
    return { value, errors };
  } catch (e) {
    return { threw: String((e as Error).message).split('\n')[0], errors };
  } finally {
    await context.close();
  }
}

test.describe('v12 API usage on v13 (mermaid-v13#1636, section 4)', () => {
  test.beforeAll(() => {
    mkdirSync(REPORT, { recursive: true });
    writeFileSync(
      join(REPORT, 'meta.json'),
      JSON.stringify({ v12: V12_VERSION, target: TARGET_LABEL }, null, 2)
    );
  });

  for (const s of SCENARIOS) {
    test(`${s.api}: ${s.id}`, async ({ browser }, info) => {
      const v12 = await runOn(browser, '/v12.html', s);
      const v13 = await runOn(browser, '/v13.html', s);
      const same =
        v12.threw === undefined &&
        v13.threw === undefined &&
        (s.same ? s.same(v12.value, v13.value) : isDeepStrictEqual(v12.value, v13.value));
      const verdict = same ? 'same' : s.expected ? 'intended' : 'differs';
      const dir = join(REPORT, 'data', info.project.name);
      mkdirSync(dir, { recursive: true });
      writeFileSync(
        join(dir, `${s.id}.json`),
        JSON.stringify({ id: s.id, v12, v13, verdict }, null, 2)
      );
      expect.soft(v12.threw, `v12 threw: the scenario itself is wrong`).toBeUndefined();
      if (!s.expected)
        expect
          .soft(
            same,
            `v13 as v12: ${JSON.stringify(v13.threw ?? v13.value)} vs ${JSON.stringify(v12.value)}`
          )
          .toBe(true);
    });
  }
});
