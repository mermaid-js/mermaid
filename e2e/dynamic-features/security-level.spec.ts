/**
 * mermaid-js/mermaid-v13#1636, section 3: "`securityLevel`: `strict`, `loose`, `antiscript`,
 * `sandbox`". Each pair of `cases.ts` (a level and an input) is drawn in a fresh page with v12
 * (conformance's `mermaid-v12` bundle, as a v12 page loads it) and in a fresh page with v13 (the
 * source, or the packages installed in `MERMAID_UNDER_TEST`, with the interactions and HTML
 * labels plugins registered). The two observations must be the same, unless the pair names the
 * difference as intended. A level that v13 retires must also warn `SECURITY_LEVEL`.
 *
 * `stricter`, which v12 does not have, runs in v13 only, against the input's own expectation.
 *
 * Results go to `report/data/<browser>/` (or `report-<version>/…`) for `build-report.ts`.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { expect, test, type Browser } from '@playwright/test';
import { INPUTS, LEVELS, STRICTER, intended, type Input, type Level } from './cases.ts';
import { observe, type Observation } from './observe.ts';
import { REPORT } from './target.ts';
import { V12_BUNDLE, writeMeta } from './v12.ts';

/** What one side did: its observation, and the page and console errors while it ran. */
interface Side {
  readonly seen: Observation;
  readonly errors: readonly string[];
}

async function drawOn(browser: Browser, path: string, level: Level, input: Input): Promise<Side> {
  const context = await browser.newContext();
  const page = await context.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  await page.route('**/v12/mermaid.min.js', (route) => route.fulfill({ path: V12_BUNDLE }));
  try {
    await page.goto(path);
    await page.waitForFunction(() => window.pageReady === true);
    const seen = await page.evaluate(observe, { text: input.text, securityLevel: level.value });
    return { seen, errors };
  } finally {
    await context.close();
  }
}

/** The fields compared between v12 and v13: everything but v13's warnings. */
const compared = ({ warnings: _warnings, ...rest }: Observation) => rest;

function write(project: string, id: string, data: unknown): void {
  const dir = join(REPORT, 'data', project);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, `${id}.json`), JSON.stringify(data, null, 2));
}

test.describe('securityLevel in v12 and v13 (mermaid-v13#1636, section 3)', () => {
  test.beforeAll(writeMeta);

  // A guard for the guard: "no script ran" means something only if the page would see it run.
  test('the observation sees script that runs', async ({ page }) => {
    await page.goto('/v13.html');
    await page.waitForFunction(() => window.pageReady === true);
    const ran = await page.evaluate(async () => {
      const w = window as unknown as { pwned?: boolean };
      w.pwned = false;
      document.getElementById('host')!.innerHTML = '<img src="x" onerror="window.pwned = true">';
      await new Promise((r) => setTimeout(r, 300));
      return w.pwned;
    });
    expect(ran).toBe(true);
  });

  for (const level of LEVELS) {
    for (const input of INPUTS) {
      test(`${level.id}: ${input.id}`, async ({ browser }, info) => {
        const v12 = await drawOn(browser, '/v12.html', level, input);
        const v13 = await drawOn(browser, '/v13.html', level, input);
        const same = isDeepStrictEqual(compared(v12.seen), compared(v13.seen));
        const why = intended(level, input);
        const verdict = same ? 'same' : why ? 'intended' : 'differs';
        const id = `${level.id}--${input.id}`;
        write(info.project.name, id, {
          id,
          level: level.id,
          input: input.id,
          v12,
          v13,
          verdict,
          why,
        });

        expect
          .soft(v12.seen.drawn, 'v12 drew it: otherwise the input itself is wrong')
          .not.toBe('error');
        expect.soft(v13.seen.drawn, 'v13 drew it').not.toBe('error');
        expect
          .soft(v13.seen.warnings.includes('SECURITY_LEVEL'), 'v13 warns SECURITY_LEVEL')
          .toBe(level.warns);
        if (!why)
          expect.soft(compared(v13.seen), 'v13 shows what v12 shows').toEqual(compared(v12.seen));
      });
    }
  }

  for (const input of INPUTS) {
    test(`stricter (v13 only): ${input.id}`, async ({ browser }, info) => {
      const v13 = await drawOn(browser, '/v13.html', STRICTER, input);
      const id = `${STRICTER.id}--${input.id}`;
      const want = input.stricter;
      const got = Object.fromEntries(
        Object.keys(want).map((k) => [k, v13.seen[k as keyof typeof want]])
      );
      const verdict = isDeepStrictEqual(got, want) ? 'same' : 'differs';
      write(info.project.name, id, { id, level: STRICTER.id, input: input.id, v13, want, verdict });
      expect.soft(v13.seen.drawn, 'v13 drew it').toBe('svg');
      expect
        .soft(v13.seen.warnings, 'stricter itself does not warn')
        .not.toContain('SECURITY_LEVEL');
      expect.soft(got, 'v13 stricter gives what the input expects').toEqual(want);
    });
  }
});
