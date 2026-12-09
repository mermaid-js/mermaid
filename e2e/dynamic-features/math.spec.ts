/**
 * mermaid-js/mermaid-v13#1636, section 3: "Icons, math (KaTeX), HTML labels", the math part.
 * Each case of `math-cases.ts` is drawn in a fresh page with v12 (conformance's `mermaid-v12`,
 * KaTeX) and in a fresh page with v13 (the source, or the packages installed in
 * `MERMAID_UNDER_TEST`, with `@mermaid-js/plugin-math` registered, MathJax). The spec finds each
 * drawn formula, records the label it is in and its size, the text the diagram shows outside
 * formulas, and whether script ran. The two records must match, sizes within
 * `SIZE_RANGE` of v12's, unless the case names the difference as intended.
 *
 * Results go to `report/data/<browser>/math--<case>.json` for `build-report.ts`.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Browser } from '@playwright/test';
import { MATH_CASES, type MathCase } from './math-cases.ts';
import { REPORT } from './target.ts';
import { V12_BUNDLE, writeMeta } from './v12.ts';

/**
 * How large a v13 formula may be, as a share of v12's, in width and in height. KaTeX and MathJax
 * set the same TeX with their own fonts and spacing, so the sizes agree only roughly.
 */
const SIZE_RANGE = [0.67, 1.5] as const;

/** One drawn formula: the label it is in (by the label's other text) and its size on the page. */
export interface SeenFormula {
  readonly label: string;
  readonly width: number;
  readonly height: number;
}

export interface MathObservation {
  readonly drawn: boolean;
  readonly error?: string;
  /** Every drawn formula, in label order. */
  readonly formulas: readonly SeenFormula[];
  /** The text the diagram shows outside formulas, word by word, sorted. */
  readonly words: readonly string[];
  readonly scriptRan: boolean;
  /** v13's warning codes, sorted. Reported, not compared. */
  readonly warnings: readonly string[];
}

/** Sent to the browser as source text: uses only `window` and `document`. */
async function observeMath(text: string): Promise<MathObservation> {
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
    return { drawn: false, error, formulas: [], words: [], scriptRan: false, warnings };
  }
  await new Promise((r) => setTimeout(r, 300));
  const svg = host.querySelector('svg')!;

  // v12: KaTeX's `<math>` (MathML) or `.katex` (HTML) in a label. v13: MathJax's glyphs, `<path>`s
  // in a `<g>` in a `<g transform>` placed in a label, beside its `<text>`.
  const v12 = [...svg.querySelectorAll('math, .katex')].filter(
    (el) => !el.parentElement?.closest('math, .katex')
  );
  const v13 = [...svg.querySelectorAll('g[transform] > g')].filter(
    (g) =>
      g.children.length > 0 &&
      [...g.children].every((c) => c.localName === 'path') &&
      !g.parentElement!.matches('.node, .cluster')
  );
  const formulas = v12.length > 0 ? v12 : v13;
  const skip = new Set<Node>(formulas);
  const textOf = (el: Element | null) => {
    if (!el) return '';
    const parts: string[] = [];
    const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      const p = n.parentElement;
      if (p?.closest('title, desc, style')) continue;
      // Not drawn: v12's `<switch>` keeps the TeX in a fallback `<text>` laid out at 0 × 0.
      const box = p?.getBoundingClientRect();
      if (box && box.width === 0 && box.height === 0) continue;
      if (formulas.some((f) => f.contains(n))) continue;
      parts.push(n.textContent ?? '');
    }
    return parts.join(' ').replace(/\s+/g, ' ').trim();
  };
  const seen: SeenFormula[] = formulas.map((f) => {
    // The label: the nearest node, edge label, actor, note or message group with text.
    let holder: Element | null = f.parentElement;
    while (holder && holder !== svg && !textOf(holder) && !holder.matches('.node, .edgeLabel'))
      holder = holder.parentElement;
    const box = f.getBoundingClientRect();
    return {
      label: holder && holder !== svg ? textOf(holder) : '',
      width: Math.round(box.width * 10) / 10,
      height: Math.round(box.height * 10) / 10,
    };
  });
  void skip;
  seen.sort((a, b) => a.label.localeCompare(b.label) || a.width - b.width);
  const words = textOf(svg).split(' ').filter(Boolean).sort();
  return { drawn: true, formulas: seen, words, scriptRan: w.pwned === true, warnings };
}

async function observeOn(browser: Browser, path: string, c: MathCase) {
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
    const seen = await page.evaluate(observeMath, c.text);
    return { seen, errors };
  } finally {
    await context.close();
  }
}

/** Whether v13's record matches v12's: formulas in the same labels, sizes in range, same text. */
export function sameMath(v12: MathObservation, v13: MathObservation): boolean {
  const inRange = (b: number, a: number) => b >= a * SIZE_RANGE[0] && b <= a * SIZE_RANGE[1];
  return (
    v12.drawn === v13.drawn &&
    v12.scriptRan === v13.scriptRan &&
    v12.formulas.length === v13.formulas.length &&
    v12.formulas.every((a, i) => {
      const b = v13.formulas[i]!;
      return a.label === b.label && inRange(b.width, a.width) && inRange(b.height, a.height);
    }) &&
    JSON.stringify(v12.words) === JSON.stringify(v13.words)
  );
}

test.describe('Math in v12 and v13 (mermaid-v13#1636, section 3)', () => {
  test.beforeAll(writeMeta);

  for (const c of MATH_CASES) {
    test(c.id, async ({ browser }, info) => {
      const v12 = await observeOn(browser, '/v12.html', c);
      const v13 = await observeOn(browser, '/v13.html', c);
      const same = sameMath(v12.seen, v13.seen);
      const verdict = same ? 'same' : c.intended ? 'intended' : 'differs';
      const dir = join(REPORT, 'data', info.project.name);
      mkdirSync(dir, { recursive: true });
      writeFileSync(
        join(dir, `math--${c.id}.json`),
        JSON.stringify({ id: c.id, v12, v13, verdict, why: c.intended }, null, 2)
      );

      expect.soft(v13.seen.drawn, 'v13 drew it').toBe(true);
      expect.soft(v13.seen.scriptRan, 'no script from a formula ran in v13').toBe(false);
      if (!c.intended)
        expect
          .soft(same, `v13 as v12: ${JSON.stringify(v13.seen)} vs ${JSON.stringify(v12.seen)}`)
          .toBe(true);
    });
  }
});
