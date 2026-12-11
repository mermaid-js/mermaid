/**
 * mermaid-js/mermaid-v13#1636, section 3: "Icons, math (KaTeX), HTML labels", the icons part.
 * Each case of `icon-cases.ts` is drawn in a fresh page with v12 (conformance's `mermaid-v12`)
 * and in a fresh page with v13 (the source, or the packages installed in `MERMAID_UNDER_TEST`,
 * with `@mermaid-js/plugin-icons` registered), after both register the same icon packs. The spec
 * finds each drawn icon by its path, and records where it is and how large, and what text the
 * diagram shows. The two records must match, sizes within `SIZE_TOLERANCE`, unless the case names
 * the difference as intended.
 *
 * Results go to `report/data/<browser>/icon--<case>.json` for `build-report.ts`.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Browser } from '@playwright/test';
import {
  ICON_CASES,
  LAZY_PACKS,
  MARKERS,
  PACKS,
  type IconCase,
  type IconPack,
} from './icon-cases.ts';
import { REPORT } from './target.ts';
import { V12_BUNDLE, writeMeta } from './v12.ts';

/** How far a drawn icon's width or height may be from v12's, as a share of v12's. */
const SIZE_TOLERANCE = 0.1;

/** One drawn icon: which, in which node (by the node's text), and its size on the page. */
export interface SeenIcon {
  readonly icon: string;
  readonly node: string;
  readonly width: number;
  readonly height: number;
}

export interface IconObservation {
  readonly drawn: boolean;
  readonly error?: string;
  /** Every drawn icon of the packs, in node and icon order. */
  readonly icons: readonly SeenIcon[];
  /** The text the diagram shows, word by word, sorted: shows an icon drawn as its name. */
  readonly words: readonly string[];
  readonly scriptRan: boolean;
  /** v13's warning codes, sorted. Reported, not compared. */
  readonly warnings: readonly string[];
}

interface Args {
  readonly text: string;
  readonly packs: readonly IconPack[];
  readonly lazy: readonly IconPack[];
  readonly markers: Readonly<Record<string, string>>;
}

/** Sent to the browser as source text: uses only `window` and `document`. */
async function observeIcons({ text, packs, lazy, markers }: Args): Promise<IconObservation> {
  const w = window as unknown as Record<string, unknown> & {
    mermaid: {
      initialize(c: Record<string, unknown>): void;
      registerIconPacks(packs: unknown[]): void;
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
  w.mermaid.registerIconPacks([
    ...packs.map((p) => ({ name: p.prefix, icons: p })),
    ...lazy.map((p) => ({ name: p.prefix, loader: () => Promise.resolve(p) })),
  ]);
  w.mermaid.initialize({ startOnLoad: false });
  const host = document.getElementById('host')!;
  let warnings: string[] = [];
  try {
    const r = await w.mermaid.render('diagram', text);
    host.innerHTML = r.svg;
    r.bindFunctions?.(host);
    warnings = [...new Set((r.warnings ?? []).map((x) => x.code))].sort();
  } catch (e) {
    const error = String((e as Error).message ?? e).split('\n')[0];
    return { drawn: false, error, icons: [], words: [], scriptRan: false, warnings };
  }
  await new Promise((r) => setTimeout(r, 300));
  const svg = host.querySelector('svg')!;
  const byMarker = new Map(Object.entries(markers).map(([name, d]) => [d, name]));
  // Each text node on its own, so text from two elements does not run together.
  const textOf = (el: Element | null) => {
    if (!el) return '';
    const parts: string[] = [];
    const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let n = walk.nextNode(); n; n = walk.nextNode())
      if (!n.parentElement?.closest('title, desc, style')) parts.push(n.textContent ?? '');
    return parts.join(' ').replace(/\s+/g, ' ').trim();
  };
  const icons: SeenIcon[] = [];
  for (const p of svg.querySelectorAll('path')) {
    const icon = byMarker.get((p.getAttribute('d') ?? '').trim());
    if (!icon) continue;
    const holder = p.closest(
      'g.node, g.icon-shape, g.architecture-service, g.architecture-group, [class*="architecture-service"], [class*="architecture-group"]'
    );
    const box = p.getBoundingClientRect();
    icons.push({
      icon,
      node: textOf(holder),
      width: Math.round(box.width * 10) / 10,
      height: Math.round(box.height * 10) / 10,
    });
  }
  icons.sort((a, b) => a.node.localeCompare(b.node) || a.icon.localeCompare(b.icon));
  const words = textOf(svg).split(' ').filter(Boolean).sort();
  return { drawn: true, icons, words, scriptRan: w.pwned === true, warnings };
}

async function observeOn(browser: Browser, path: string, c: IconCase) {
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
    const seen = await page.evaluate(observeIcons, {
      text: c.text,
      packs: PACKS,
      lazy: LAZY_PACKS,
      markers: MARKERS,
    });
    return { seen, errors };
  } finally {
    await context.close();
  }
}

/** Whether v13's record matches v12's: the same icons in the same nodes, sizes within tolerance. */
export function sameIcons(v12: IconObservation, v13: IconObservation): boolean {
  const near = (a: number, b: number) => Math.abs(a - b) <= Math.max(1, b * SIZE_TOLERANCE);
  return (
    v12.drawn === v13.drawn &&
    v12.scriptRan === v13.scriptRan &&
    v12.icons.length === v13.icons.length &&
    v12.icons.every((a, i) => {
      const b = v13.icons[i]!;
      return (
        a.icon === b.icon && a.node === b.node && near(b.width, a.width) && near(b.height, a.height)
      );
    }) &&
    JSON.stringify(v12.words) === JSON.stringify(v13.words)
  );
}

test.describe('Icons in v12 and v13 (mermaid-v13#1636, section 3)', () => {
  test.beforeAll(writeMeta);

  for (const c of ICON_CASES) {
    test(c.id, async ({ browser }, info) => {
      const v12 = await observeOn(browser, '/v12.html', c);
      const v13 = await observeOn(browser, '/v13.html', c);
      const same = sameIcons(v12.seen, v13.seen);
      const verdict = same ? 'same' : c.intended ? 'intended' : 'differs';
      const dir = join(REPORT, 'data', info.project.name);
      mkdirSync(dir, { recursive: true });
      writeFileSync(
        join(dir, `icon--${c.id}.json`),
        JSON.stringify({ id: c.id, v12, v13, verdict, why: c.intended }, null, 2)
      );

      expect.soft(v12.seen.drawn, 'v12 drew it: otherwise the case itself is wrong').toBe(true);
      expect.soft(v13.seen.drawn, 'v13 drew it').toBe(true);
      expect.soft(v13.seen.scriptRan, 'no script from an icon ran in v13').toBe(false);
      if (!c.intended)
        expect
          .soft(same, `v13 as v12: ${JSON.stringify(v13.seen)} vs ${JSON.stringify(v12.seen)}`)
          .toBe(true);
    });
  }
});
