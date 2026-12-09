/**
 * mermaid-js/mermaid-v13#1636, section 3: "Icons, math (KaTeX), HTML labels", the HTML labels part.
 * Each case of `html-label-cases.ts` is drawn and mounted in a fresh page with v12 (conformance's
 * `mermaid-v12`, which draws HTML labels by default) and in a fresh page with v13 (the source, or
 * the packages installed in `MERMAID_UNDER_TEST`, with `@mermaid-js/plugin-html-labels`
 * registered). The spec reads each `<foreignObject>` label: its role, its lines of text, the
 * elements in it, its size, its links, images and inline colours. It also reads the text drawn
 * outside HTML labels, and whether script ran. The two records must match, sizes within
 * `SIZE_RANGE` of v12's, unless the case names the difference as intended.
 *
 * Results go to `report/data/<browser>/html--<case>.json` for `build-report.ts`.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Browser } from '@playwright/test';
import { HTML_LABEL_CASES, type HtmlLabelCase } from './html-label-cases.ts';
import { REPORT } from './target.ts';
import { V12_BUNDLE, writeMeta } from './v12.ts';

/** How large a v13 label may be, as a share of v12's, in width and in height. */
const SIZE_RANGE = [0.8, 1.25] as const;

export interface SeenLink {
  readonly href: string;
  readonly target: string;
  readonly rel: string;
}

/** One HTML label, as mounted. */
export interface SeenLabel {
  /** `node` or `edge`, from v12's `nodeLabel` / `edgeLabel` class; empty without one. */
  readonly role: string;
  /** The lines the reader sees (`innerText`, split at line breaks). */
  readonly lines: readonly string[];
  /** The elements in the label, sorted, without the wrappers `div`, `span` and `p`. */
  readonly tags: readonly string[];
  readonly width: number;
  readonly height: number;
  readonly links: readonly SeenLink[];
  /** Each image's size on the page. */
  readonly images: readonly { width: number; height: number }[];
  /** The computed colour of each element with a `style` attribute. */
  readonly colors: readonly string[];
}

export interface HtmlLabelObservation {
  readonly drawn: boolean;
  readonly error?: string;
  /** Every HTML label, sorted by its text. */
  readonly labels: readonly SeenLabel[];
  /** The text drawn outside HTML labels, word by word, sorted. */
  readonly svgWords: readonly string[];
  readonly scriptRan: boolean;
  /** v13's warning codes, sorted. Reported, not compared. */
  readonly warnings: readonly string[];
}

/** Sent to the browser as source text: uses only `window` and `document`. */
async function observeLabels(text: string): Promise<HtmlLabelObservation> {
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
    return { drawn: false, error, labels: [], svgWords: [], scriptRan: false, warnings };
  }
  // Images load and `onerror` fires.
  await new Promise((r) => setTimeout(r, 300));
  const svg = host.querySelector('svg')!;
  const round = (n: number) => Math.round(n * 10) / 10;

  const labels: SeenLabel[] = [...svg.querySelectorAll('foreignObject')].map((fo) => {
    const roleEl = fo.querySelector('.nodeLabel, .edgeLabel');
    const role = roleEl ? (roleEl.classList.contains('edgeLabel') ? 'edge' : 'node') : '';
    const inner = (fo.firstElementChild as HTMLElement | null) ?? null;
    const lines = (inner?.innerText ?? fo.textContent ?? '')
      .split('\n')
      .map((l) => l.replace(/\s+/g, ' ').trim())
      .filter(Boolean);
    const tags = [
      ...new Set(
        [...fo.querySelectorAll('*')]
          .map((e) => e.localName)
          .filter((t) => !['div', 'span', 'p'].includes(t))
      ),
    ].sort();
    // The content's size: v12 gives every flowchart node's `<foreignObject>` its wrapping width.
    const textRects = [...fo.querySelectorAll('*')].flatMap((e) =>
      [...e.childNodes]
        .filter((n) => n.nodeType === Node.TEXT_NODE && n.textContent!.trim())
        .map((n) => {
          const range = document.createRange();
          range.selectNodeContents(n);
          return range.getBoundingClientRect();
        })
    );
    const leaves = [
      ...textRects,
      ...[...fo.querySelectorAll('img')].map((e) => e.getBoundingClientRect()),
    ].filter((r) => r.width > 0 || r.height > 0);
    const left = Math.min(...leaves.map((r) => r.left));
    const right = Math.max(...leaves.map((r) => r.right));
    const top = Math.min(...leaves.map((r) => r.top));
    const bottom = Math.max(...leaves.map((r) => r.bottom));
    const box = leaves.length
      ? { width: right - left, height: bottom - top }
      : { width: 0, height: 0 };
    const links = [...fo.querySelectorAll('a')].map((a) => ({
      href: a.getAttribute('href') ?? '',
      target: a.getAttribute('target') ?? '',
      rel: a.getAttribute('rel') ?? '',
    }));
    const images = [...fo.querySelectorAll('img')].map((i) => {
      const b = i.getBoundingClientRect();
      return { width: round(b.width), height: round(b.height) };
    });
    // Colours the author set: not the wrappers', which carry the theme's text colour.
    const colors = [...fo.querySelectorAll('[style]')]
      .filter((e) => e !== inner && !e.matches('.html-label, .nodeLabel, .edgeLabel'))
      .filter((e) => /(^|;)\s*color\s*:/i.test(e.getAttribute('style') ?? ''))
      .map((e) => getComputedStyle(e).color);
    return {
      role,
      lines,
      tags,
      width: round(box.width),
      height: round(box.height),
      links,
      images,
      colors,
    };
  });
  labels.sort((a, b) => a.lines.join(' ').localeCompare(b.lines.join(' ')) || a.width - b.width);

  const parts: string[] = [];
  const walk = document.createTreeWalker(svg, NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    const p = n.parentElement;
    if (!p || p.closest('foreignObject, title, desc, style')) continue;
    const b = p.getBoundingClientRect();
    if (b.width === 0 && b.height === 0) continue;
    parts.push(n.textContent ?? '');
  }
  const svgWords = parts.join(' ').split(/\s+/).filter(Boolean).sort();
  return { drawn: true, labels, svgWords, scriptRan: w.pwned === true, warnings };
}

async function observeOn(browser: Browser, path: string, c: HtmlLabelCase) {
  const context = await browser.newContext();
  const page = await context.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  await page.route('**/v12/mermaid.min.js', (route) => route.fulfill({ path: V12_BUNDLE }));
  // Links are read, never followed; `iframe` and image sources outside the page are not fetched.
  await page.route(/^https?:\/\/(?!localhost|127\.0\.0\.1)/, (route) => route.abort());
  try {
    await page.goto(path);
    await page.waitForFunction(() => window.pageReady === true);
    const seen = await page.evaluate(observeLabels, c.text);
    return { seen, errors };
  } finally {
    await context.close();
  }
}

/**
 * Whether v13's record matches v12's: the same labels, each with the same role, lines, elements,
 * link targets, images and colours, sizes in range, and the same text outside them. `rel` is
 * reported, not compared.
 */
export function sameLabels(v12: HtmlLabelObservation, v13: HtmlLabelObservation): boolean {
  const inRange = (b: number, a: number) =>
    a === 0 ? b === 0 : b >= a * SIZE_RANGE[0] && b <= a * SIZE_RANGE[1];
  const json = (x: unknown) => JSON.stringify(x);
  return (
    v12.drawn === v13.drawn &&
    v12.scriptRan === v13.scriptRan &&
    v12.labels.length === v13.labels.length &&
    v12.labels.every((a, i) => {
      const b = v13.labels[i]!;
      return (
        a.role === b.role &&
        json(a.lines) === json(b.lines) &&
        json(a.tags) === json(b.tags) &&
        json(a.links.map((l) => [l.href, l.target])) ===
          json(b.links.map((l) => [l.href, l.target])) &&
        a.images.length === b.images.length &&
        a.images.every(
          (im, j) =>
            inRange(b.images[j]!.width, im.width) && inRange(b.images[j]!.height, im.height)
        ) &&
        json(a.colors) === json(b.colors) &&
        inRange(b.width, a.width) &&
        inRange(b.height, a.height)
      );
    }) &&
    json(v12.svgWords) === json(v13.svgWords)
  );
}

test.describe('HTML labels in v12 and v13 (mermaid-v13#1636, section 3)', () => {
  test.beforeAll(writeMeta);

  for (const c of HTML_LABEL_CASES) {
    test(c.id, async ({ browser }, info) => {
      const v12 = await observeOn(browser, '/v12.html', c);
      const v13 = await observeOn(browser, '/v13.html', c);
      const same = sameLabels(v12.seen, v13.seen);
      const verdict = same ? 'same' : c.intended ? 'intended' : 'differs';
      const dir = join(REPORT, 'data', info.project.name);
      mkdirSync(dir, { recursive: true });
      writeFileSync(
        join(dir, `html--${c.id}.json`),
        JSON.stringify({ id: c.id, v12, v13, verdict, why: c.intended }, null, 2)
      );

      expect.soft(v13.seen.drawn, 'v13 drew it').toBe(true);
      expect.soft(v13.seen.scriptRan, 'no script from a label ran in v13').toBe(false);
      if (!c.intended)
        expect
          .soft(same, `v13 as v12: ${JSON.stringify(v13.seen)} vs ${JSON.stringify(v12.seen)}`)
          .toBe(true);
    });
  }
});
