/**
 * mermaid-js/mermaid-v13#1636, section 3: "Accessibility". Each case of `a11y-cases.ts` is drawn
 * in a fresh page with v12 (conformance's `mermaid-v12`) and in a fresh page with v13 (the source,
 * or the packages installed in `MERMAID_UNDER_TEST`). The spec records the SVG's `role` (reported,
 * not compared: D29) and `aria-roledescription`, the accessible name and description that
 * `aria-labelledby` and `aria-describedby` lead to, and, with two copies of the diagram on one
 * page, any duplicate id and whether each SVG's references stay inside it. A keyboard case also
 * records what each Tab press (Option+Tab in WebKit) focuses, and where Enter then goes.
 * Playwright's aria snapshot is reported. The two records must match, unless the case names the
 * difference as intended.
 *
 * Results go to `report/data/<browser>/a11y--<case>.json` for `build-report.ts`.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Browser } from '@playwright/test';
import { A11Y_CASES, type A11yCase } from './a11y-cases.ts';
import { REPORT } from './target.ts';
import { V12_BUNDLE, writeMeta } from './v12.ts';

export interface A11yObservation {
  readonly drawn: boolean;
  readonly error?: string;
  /** Reported, not compared (D29). */
  readonly role: string;
  readonly roledescription: string;
  /** The text `aria-labelledby` leads to, else `aria-label`. */
  readonly name: string;
  /** The text `aria-describedby` leads to. */
  readonly description: string;
  /** With two copies on one page: ids that occur more than once. */
  readonly duplicateIds: readonly string[];
  /** With two copies on one page: whether each SVG's `aria-*` references resolve inside it. */
  readonly ownReferences: boolean;
  /** For a keyboard case: what each Tab press focused (a link's URL, or the element). */
  readonly focus: readonly string[];
  /** For a keyboard case: where Enter on the last focused element went. */
  readonly enter: readonly string[];
  /** Playwright's aria snapshot of the diagram. Reported, not compared. */
  readonly aria: string;
  /** v13's warning codes, sorted. Reported, not compared. */
  readonly warnings: readonly string[];
}

type Mermaid = {
  initialize(c: Record<string, unknown>): void;
  render(
    id: string,
    text: string
  ): Promise<{
    svg: string;
    bindFunctions?: (el: Element) => void;
    warnings?: readonly { code: string }[];
  }>;
};

/** Sent to the browser as source text: draws one copy and reads its accessibility. */
async function drawOne(text: string) {
  const m = (window as unknown as { mermaid: Mermaid }).mermaid;
  m.initialize({ startOnLoad: false });
  const host = document.getElementById('host')!;
  try {
    const r = await m.render('a11y1', text);
    host.innerHTML = r.svg;
    r.bindFunctions?.(host);
    const svg = host.querySelector('svg')!;
    const refText = (attr: string) =>
      (svg.getAttribute(attr) ?? '')
        .split(/\s+/)
        .filter(Boolean)
        .map((id) => document.getElementById(id)?.textContent ?? '')
        .join(' ')
        .replace(/\s+/g, ' ')
        .trim();
    return {
      drawn: true,
      role: svg.getAttribute('role') ?? '',
      roledescription: svg.getAttribute('aria-roledescription') ?? '',
      name: refText('aria-labelledby') || (svg.getAttribute('aria-label') ?? ''),
      description: refText('aria-describedby'),
      warnings: [...new Set((r.warnings ?? []).map((x) => x.code))].sort(),
    };
  } catch (e) {
    return {
      drawn: false,
      error: String((e as Error).message ?? e).split('\n')[0],
      role: '',
      roledescription: '',
      name: '',
      description: '',
      warnings: [],
    };
  }
}

/** Sent to the browser: draws two copies side by side, and checks their ids and references. */
async function drawTwo(text: string) {
  const m = (window as unknown as { mermaid: Mermaid }).mermaid;
  const host = document.getElementById('host')!;
  host.innerHTML = '';
  for (const id of ['a11y2', 'a11y3']) {
    const r = await m.render(id, text);
    const div = document.createElement('div');
    div.innerHTML = r.svg;
    host.append(div);
  }
  const ids = [...host.querySelectorAll('[id]')].map((e) => e.id);
  const duplicateIds = [...new Set(ids.filter((id, i) => ids.indexOf(id) !== i))].sort();
  const ownReferences = [...host.querySelectorAll(':scope > div > svg')].every((svg) =>
    ['aria-labelledby', 'aria-describedby'].every((attr) =>
      (svg.getAttribute(attr) ?? '')
        .split(/\s+/)
        .filter(Boolean)
        .every((id) => {
          const target = document.getElementById(id);
          return target !== null && svg.contains(target);
        })
    )
  );
  return { duplicateIds, ownReferences };
}

/** Sent to the browser: what has focus, as a link's URL or the element's name. */
function focused(): string {
  const e = document.activeElement;
  if (!e || e === document.body) return '(page)';
  const a = e.closest('a');
  if (a) return a.getAttribute('href') ?? a.getAttribute('xlink:href') ?? '(link)';
  return `<${e.localName}>`;
}

async function observeOn(browser: Browser, path: string, c: A11yCase, tabKey: string) {
  const context = await browser.newContext();
  const page = await context.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  await page.route('**/v12/mermaid.min.js', (route) => route.fulfill({ path: V12_BUNDLE }));
  const enter: string[] = [];
  await context.route(/^https?:\/\/example\.com\//, (route) => {
    if (route.request().isNavigationRequest()) enter.push(route.request().url());
    // 204 No Content: the browser stays on the page it is on.
    return route.fulfill({ status: 204 });
  });
  try {
    await page.goto(path);
    await page.waitForFunction(() => window.pageReady === true);
    const one = await page.evaluate(drawOne, c.text);
    let aria = '';
    const focus: string[] = [];
    let twice = { duplicateIds: [] as string[], ownReferences: true };
    if (one.drawn) {
      aria = await page.locator('#host').ariaSnapshot();
      if (c.tabs) {
        await page.evaluate(() => {
          document.body.tabIndex = -1;
          document.body.focus();
        });
        for (let i = 0; i < c.tabs; i++) {
          await page.keyboard.press(tabKey);
          focus.push(await page.evaluate(focused));
        }
        await page.keyboard.press('Enter');
        await page.waitForTimeout(300);
      }
      twice = await page.evaluate(drawTwo, c.text);
    }
    const seen: A11yObservation = { ...one, ...twice, focus, enter: [...enter], aria };
    return { seen, errors };
  } finally {
    await context.close();
  }
}

/**
 * Whether v13's record matches v12's: name, description, role description, no duplicate ids,
 * references inside their own SVG, focus order and where Enter goes. `role` and the aria snapshot
 * are reported, not compared.
 */
export function sameA11y(v12: A11yObservation, v13: A11yObservation): boolean {
  const pick = (o: A11yObservation) =>
    JSON.stringify([
      o.drawn,
      o.name,
      o.description,
      o.roledescription,
      o.duplicateIds,
      o.ownReferences,
      o.focus,
      o.enter,
    ]);
  return pick(v12) === pick(v13);
}

test.describe('Accessibility in v12 and v13 (mermaid-v13#1636, section 3)', () => {
  test.beforeAll(writeMeta);

  for (const c of A11Y_CASES) {
    test(c.id, async ({ browser, browserName }, info) => {
      // WebKit's Tab skips links, as Safari's does unless asked; Option+Tab reaches them.
      const tabKey = browserName === 'webkit' ? 'Alt+Tab' : 'Tab';
      const v12 = await observeOn(browser, '/v12.html', c, tabKey);
      const v13 = await observeOn(browser, '/v13.html', c, tabKey);
      const same = sameA11y(v12.seen, v13.seen);
      const verdict = same ? 'same' : c.intended ? 'intended' : 'differs';
      const dir = join(REPORT, 'data', info.project.name);
      mkdirSync(dir, { recursive: true });
      writeFileSync(
        join(dir, `a11y--${c.id}.json`),
        JSON.stringify({ id: c.id, v12, v13, verdict, why: c.intended }, null, 2)
      );

      if (v12.seen.drawn) expect.soft(v13.seen.drawn, 'v13 drew it').toBe(true);
      expect.soft(v13.seen.duplicateIds, 'no id twice with two v13 diagrams').toEqual([]);
      expect.soft(v13.seen.ownReferences, 'each v13 SVG names its own title').toBe(true);
      if (!c.intended)
        expect
          .soft(same, `v13 as v12: ${JSON.stringify(v13.seen)} vs ${JSON.stringify(v12.seen)}`)
          .toBe(true);
    });
  }
});
