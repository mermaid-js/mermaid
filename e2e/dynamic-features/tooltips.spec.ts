/**
 * mermaid-js/mermaid-v13#1636, section 3: "Tooltips and hover". Each case of
 * `tooltip-cases.ts` is drawn in a fresh page with v12 (conformance's `mermaid-v12`) and in a
 * fresh page with v13 (the source, or the packages installed in `MERMAID_UNDER_TEST`, with the
 * interactions and HTML labels plugins registered), as `security-level.spec.ts` draws it. Then
 * the mouse moves over each node, or each pie slice, and the spec records what the user is
 * shown. The two records must be the same, unless the case names the difference as intended.
 *
 * Results go to `report/data/<browser>/tooltip--<case>.json` for `build-report.ts`.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { expect, test, type Browser, type Page } from '@playwright/test';
import { TOOLTIP_CASES, type TooltipCase } from './tooltip-cases.ts';
import { REPORT } from './target.ts';
import { V12_BUNDLE, writeMeta } from './v12.ts';

/** What the user is shown when the mouse is over one node. */
export interface SeenTooltip {
  /** The node's own text, without its tooltip. */
  readonly node: string;
  /** The tooltip's text, or `null` for none. */
  readonly tooltip: string | null;
  /** HTML elements the tooltip draws, by tag name (v12's `div` only). */
  readonly tags: readonly string[];
}

/**
 * How large and how opaque one pie slice is drawn, at rest, under the mouse, and after: the
 * effective scale (v12 sets the CSS `scale` property, v13 `transform: scale(…)`, so both are
 * multiplied) and the computed `opacity`.
 */
export interface SeenSlice {
  readonly rest: readonly [number, string];
  readonly hovered: readonly [number, string];
  readonly after: readonly [number, string];
}

export interface TooltipObservation {
  readonly drawn: boolean;
  readonly error?: string;
  readonly tooltips: readonly SeenTooltip[];
  readonly slices: readonly SeenSlice[];
  /** The text of each `circle > title`, sorted, repeats kept. */
  readonly titles: readonly string[];
  /** Whether script from the diagram text ran (`window.pwned`). */
  readonly scriptRan: boolean;
  /** v13's warning codes, sorted. Reported, not compared. */
  readonly warnings: readonly string[];
}

/** Draws `text` into `#host` as a v12 integration does; returns the warning codes, or the error. */
async function draw(
  page: Page,
  c: TooltipCase
): Promise<{ warnings: string[] } | { error: string }> {
  return page.evaluate(
    async ({ text, securityLevel }) => {
      const w = window as unknown as Record<string, unknown> & {
        mermaid: {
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
      };
      w.pwned = false;
      w.cb = () => undefined;
      w.mermaid.initialize(
        securityLevel === undefined ? { startOnLoad: false } : { startOnLoad: false, securityLevel }
      );
      const host = document.getElementById('host')!;
      try {
        const r = await w.mermaid.render('diagram', text);
        host.innerHTML = r.svg;
        r.bindFunctions?.(host);
        return { warnings: [...new Set((r.warnings ?? []).map((x) => x.code))].sort() };
      } catch (e) {
        return { error: String((e as Error).message ?? e).split('\n')[0]! };
      }
    },
    { text: c.text, securityLevel: c.securityLevel }
  );
}

/** Moves the mouse off the diagram and waits for v12's 200 ms fade to end. */
async function leave(page: Page): Promise<void> {
  await page.mouse.move(1, 1);
  await page.waitForTimeout(300);
}

async function readTooltips(page: Page): Promise<SeenTooltip[]> {
  const nodes = page.locator('#host svg g.node');
  const seen: SeenTooltip[] = [];
  for (let i = 0; i < (await nodes.count()); i++) {
    const node = nodes.nth(i);
    await leave(page);
    await node.hover({ force: true });
    await page.waitForTimeout(300);
    seen.push(
      await node.evaluate((el) => {
        const own = el.querySelector(':scope > title, :scope > a > title');
        const clone = el.cloneNode(true) as Element;
        for (const t of clone.querySelectorAll('title')) t.remove();
        const text = (clone.textContent ?? '').replace(/\s+/g, ' ').trim();
        // v12: the shared `div.mermaidTooltip`, shown while the mouse is over a node.
        const div = document.querySelector<HTMLElement>('div.mermaidTooltip');
        if (div && Number(getComputedStyle(div).opacity) > 0)
          return {
            node: text,
            tooltip: (div.textContent ?? '').replace(/\s+/g, ' ').trim(),
            tags: [...new Set([...div.querySelectorAll('*')].map((e) => e.localName))].sort(),
          };
        // v13: the node's `<title>`, which the browser shows.
        const tip = own?.textContent?.replace(/\s+/g, ' ').trim();
        return { node: text, tooltip: tip ? tip : null, tags: [] };
      })
    );
  }
  await leave(page);
  return seen.sort((a, b) => a.node.localeCompare(b.node));
}

async function readSlices(page: Page): Promise<SeenSlice[]> {
  const slices = page.locator('#host svg path.pieCircle');
  const style = (i: number) =>
    slices.nth(i).evaluate((el) => {
      const s = getComputedStyle(el);
      const fromTransform = s.transform === 'none' ? 1 : new DOMMatrix(s.transform).a;
      const fromScale = s.scale === 'none' ? 1 : parseFloat(s.scale);
      return [Math.round(fromTransform * fromScale * 1000) / 1000, s.opacity] as [number, string];
    });
  const seen: SeenSlice[] = [];
  for (let i = 0; i < (await slices.count()); i++) {
    await leave(page);
    const rest = await style(i);
    await slices.nth(i).hover({ force: true });
    await page.waitForTimeout(300);
    const hovered = await style(i);
    await leave(page);
    seen.push({ rest, hovered, after: await style(i) });
  }
  return seen;
}

async function observeOn(browser: Browser, path: string, c: TooltipCase) {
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
    const drawn = await draw(page, c);
    if ('error' in drawn) {
      const seen: TooltipObservation = {
        drawn: false,
        error: drawn.error,
        tooltips: [],
        slices: [],
        titles: [],
        scriptRan: false,
        warnings: [],
      };
      return { seen, errors };
    }
    const tooltips = c.kind === 'tooltips' ? await readTooltips(page) : [];
    const slices = c.kind === 'slices' ? await readSlices(page) : [];
    const titles =
      c.kind === 'titles'
        ? await page.evaluate(() =>
            [...document.querySelectorAll('#host svg circle > title')]
              .map((t) => (t.textContent ?? '').trim())
              .sort()
          )
        : [];
    const scriptRan = await page.evaluate(() => (window as { pwned?: boolean }).pwned === true);
    const seen: TooltipObservation = {
      drawn: true,
      tooltips,
      slices,
      titles,
      scriptRan,
      warnings: drawn.warnings,
    };
    return { seen, errors };
  } finally {
    await context.close();
  }
}

/** The fields compared between v12 and v13: everything but v13's warnings. */
const compared = ({ warnings: _warnings, ...rest }: TooltipObservation) => rest;

/**
 * Each slice's scale at rest, under the mouse and after. An intended difference in opacity
 * (D909) leaves this to compare, so a case marked intended still fails when the hover breaks.
 */
const scales = (o: TooltipObservation) =>
  o.slices.map((s) => [s.rest[0], s.hovered[0], s.after[0]]);

test.describe('Tooltips and hover in v12 and v13 (mermaid-v13#1636, section 3)', () => {
  test.beforeAll(writeMeta);

  for (const c of TOOLTIP_CASES) {
    test(c.id, async ({ browser }, info) => {
      const v12 = await observeOn(browser, '/v12.html', c);
      const v13 = await observeOn(browser, '/v13.html', c);
      const same = isDeepStrictEqual(compared(v12.seen), compared(v13.seen));
      const sameScale = isDeepStrictEqual(scales(v12.seen), scales(v13.seen));
      const verdict = same ? 'same' : c.intended && sameScale ? 'intended' : 'differs';
      const dir = join(REPORT, 'data', info.project.name);
      mkdirSync(dir, { recursive: true });
      writeFileSync(
        join(dir, `tooltip--${c.id}.json`),
        JSON.stringify({ id: c.id, v12, v13, verdict, why: c.intended }, null, 2)
      );

      expect.soft(v12.seen.drawn, 'v12 drew it: otherwise the case itself is wrong').toBe(true);
      expect.soft(v13.seen.drawn, 'v13 drew it').toBe(true);
      expect.soft(v13.seen.scriptRan, 'no script from the diagram ran in v13').toBe(false);
      if (c.kind === 'tooltips')
        expect
          .soft(
            v12.seen.tooltips.some((t) => t.tooltip !== null),
            'v12 showed a tooltip: otherwise the case does not test one'
          )
          .toBe(true);
      if (c.kind === 'titles')
        expect
          .soft(v12.seen.titles.length, 'v12 wrote titles: otherwise the case tests none')
          .toBeGreaterThan(0);
      if (!c.intended)
        expect.soft(compared(v13.seen), 'v13 shows what v12 shows').toEqual(compared(v12.seen));
      if (c.kind === 'slices') {
        expect
          .soft(v12.seen.slices.length, 'v12 drew slices: otherwise the case tests none')
          .toBeGreaterThan(0);
        expect
          .soft(scales(v13.seen), 'v13 scales each slice as v12 does')
          .toEqual(scales(v12.seen));
      }
    });
  }
});
