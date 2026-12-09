/**
 * mermaid-js/mermaid-v13#1636, section 3: "Click callbacks and links". Each case of
 * `click-cases.ts` is drawn in a fresh page with v12 (conformance's `mermaid-v12`) and in a fresh
 * page with v13 (the source, or the packages installed in `MERMAID_UNDER_TEST`, with
 * `@mermaid-js/plugin-interactions` registered), with `securityLevel: 'loose'`, in v12's call
 * pattern: `render()`, insert the svg, `bindFunctions(el)`. Each target is then clicked with the
 * mouse, and the spec records, per click, where the browser went (in the same tab or a new one),
 * which callbacks ran with which arguments, and the links of any open actor menu. The two records
 * must match, unless the case names the difference as intended.
 *
 * Results go to `report/data/<browser>/click--<case>.json` for `build-report.ts`.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Browser } from '@playwright/test';
import { CLICK_CASES, type ClickCase, type ClickTarget } from './click-cases.ts';
import { REPORT } from './target.ts';
import { V12_BUNDLE, writeMeta } from './v12.ts';

export interface SeenCall {
  readonly fn: string;
  readonly args: readonly unknown[];
}

export interface SeenNavigation {
  readonly url: string;
  readonly newTab: boolean;
}

export interface SeenMenuLink {
  readonly text: string;
  readonly href: string;
  readonly target: string;
}

/** What one click did. */
export interface SeenClick {
  readonly target: string;
  /** Whether the target was found on the page. */
  readonly found: boolean;
  readonly navigations: readonly SeenNavigation[];
  readonly calls: readonly SeenCall[];
  /** The links of every actor menu shown after the click. */
  readonly menu: readonly SeenMenuLink[];
}

export interface ClickObservation {
  readonly drawn: boolean;
  readonly error?: string;
  readonly clicks: readonly SeenClick[];
  /** v13's warning codes, sorted. Reported, not compared. */
  readonly warnings: readonly string[];
}

/** Sent to the browser as source text: draws the diagram and records the callbacks it calls. */
async function draw(text: string) {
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
  const calls: { fn: string; args: unknown[] }[] = [];
  w.__calls = calls;
  for (const fn of ['callback', 'fn', 'cb']) w[fn] = (...args: unknown[]) => calls.push({ fn, args });
  w.mermaid.initialize({ startOnLoad: false, securityLevel: 'loose' });
  const host = document.getElementById('host')!;
  try {
    const r = await w.mermaid.render('diagram', text);
    host.innerHTML = r.svg;
    r.bindFunctions?.(host);
    const warnings = [...new Set((r.warnings ?? []).map((x) => x.code))].sort();
    return { drawn: true, warnings };
  } catch (e) {
    return { drawn: false, error: String((e as Error).message ?? e).split('\n')[0], warnings: [] };
  }
}

/** Sent to the browser: the point to click for a target, or `null` when it is not on the page. */
function locate(t: ClickTarget): { x: number; y: number } | null {
  const host = document.getElementById('host')!;
  const visible = (e: Element) => {
    for (let p: Element | null = e; p && p !== host; p = p.parentElement)
      if (getComputedStyle(p).display === 'none') return false;
    const r = e.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden';
  };
  if (t.where === 'menu') {
    const link = [...host.querySelectorAll('a')].find(
      (a) =>
        a.closest('[class*="actorPopupMenu"]') && a.textContent?.trim() === t.label && visible(a)
    );
    if (!link) return null;
    const r = link.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  }
  // Every place the label is drawn, top first: `bottom` takes the last, any other the first.
  const found: DOMRect[] = [];
  const walk = document.createTreeWalker(host, NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    if (n.textContent?.trim() !== t.label) continue;
    const p = n.parentElement;
    if (!p || p.closest('title, desc, style, [class*="actorPopupMenu"]')) continue;
    const range = document.createRange();
    range.selectNodeContents(n);
    const r = range.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) found.push(r);
  }
  found.sort((a, b) => a.top - b.top);
  const r = t.where === 'bottom' ? found.at(-1) : found[0];
  if (!r) return null;
  const x = r.left + r.width / 2;
  const y = r.top + r.height / 2;
  if (t.where !== 'edge') return { x, y };
  // The shape under the text, clicked just inside its left edge.
  const shape = document
    .elementsFromPoint(x, y)
    .find((e) => e.localName === 'rect' || e.localName === 'path' || e.localName === 'polygon');
  if (!shape) return null;
  return { x: shape.getBoundingClientRect().left + 3, y };
}

/** Sent to the browser: the callbacks recorded since the last read, and the open menus' links. */
function collect() {
  const w = window as unknown as { __calls: { fn: string; args: unknown[] }[] };
  const calls = w.__calls.splice(0);
  const host = document.getElementById('host')!;
  // Shown: no ancestor is `display: none`. WebKit gives SVG inside a hidden group a size.
  const shown = (e: Element) => {
    for (let p: Element | null = e; p && p !== host; p = p.parentElement)
      if (getComputedStyle(p).display === 'none') return false;
    const r = e.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden';
  };
  const menu = [...host.querySelectorAll('[class*="actorPopupMenu"] a')]
    .filter(shown)
    .map((a) => ({
      text: a.textContent?.trim() ?? '',
      // v12's menu links are SVG `<a xlink:href>`.
      href: a.getAttribute('href') ?? a.getAttribute('xlink:href') ?? '',
      target: a.getAttribute('target') ?? '',
    }));
  return { calls, menu };
}

async function observeOn(browser: Browser, path: string, c: ClickCase) {
  const context = await browser.newContext();
  const page = await context.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error' && !m.text().includes('ERR_FAILED')) errors.push(m.text());
  });
  await page.route('**/v12/mermaid.min.js', (route) => route.fulfill({ path: V12_BUNDLE }));
  let navigations: SeenNavigation[] = [];
  await context.route(/^https?:\/\/example\.com\//, (route) => {
    const req = route.request();
    if (req.isNavigationRequest()) {
      // A new tab's first request can come before its frame exists.
      let newTab = true;
      try {
        newTab = req.frame().page() !== page;
      } catch {
        // No frame yet: a new tab.
      }
      navigations.push({ url: req.url(), newTab });
    }
    // 204 No Content: the browser stays on the page it is on.
    return route.fulfill({ status: 204 });
  });
  try {
    await page.goto(path);
    await page.waitForFunction(() => window.pageReady === true);
    const drawn = await page.evaluate(draw, c.text);
    const clicks: SeenClick[] = [];
    if (drawn.drawn) {
      for (const t of c.targets) {
        const target = `${t.label}${t.where && t.where !== 'text' ? ` (${t.where})` : ''}`;
        navigations = [];
        await page.evaluate(collect);
        const at = await page.evaluate(locate, t);
        if (at) {
          await page.mouse.click(at.x, at.y);
          await page.waitForTimeout(400);
        }
        const { calls, menu } = await page.evaluate(collect);
        clicks.push({ target, found: at !== null, navigations: [...navigations], calls, menu });
      }
    }
    const seen: ClickObservation = { ...drawn, clicks };
    return { seen, errors };
  } finally {
    await context.close();
  }
}

/** Whether v13's record matches v12's: the same clicks found, navigations, calls and menus. */
export function sameClicks(v12: ClickObservation, v13: ClickObservation): boolean {
  const strip = (o: ClickObservation) => JSON.stringify([o.drawn, o.clicks]);
  return strip(v12) === strip(v13);
}

test.describe('Click callbacks and links in v12 and v13 (mermaid-v13#1636, section 3)', () => {
  test.beforeAll(writeMeta);

  for (const c of CLICK_CASES) {
    test(c.id, async ({ browser }, info) => {
      const v12 = await observeOn(browser, '/v12.html', c);
      const v13 = await observeOn(browser, '/v13.html', c);
      const same = sameClicks(v12.seen, v13.seen);
      const verdict = same ? 'same' : c.intended ? 'intended' : 'differs';
      const dir = join(REPORT, 'data', info.project.name);
      mkdirSync(dir, { recursive: true });
      writeFileSync(
        join(dir, `click--${c.id}.json`),
        JSON.stringify({ id: c.id, v12, v13, verdict, why: c.intended }, null, 2)
      );

      expect.soft(v13.seen.drawn, 'v13 drew it').toBe(true);
      expect
        .soft(
          v12.seen.clicks.every((k) => k.found),
          'every target is on v12’s page'
        )
        .toBe(true);
      if (!c.intended)
        expect
          .soft(same, `v13 as v12: ${JSON.stringify(v13.seen)} vs ${JSON.stringify(v12.seen)}`)
          .toBe(true);
    });
  }
});
