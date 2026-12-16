/**
 * The docs' syntax pages, example by example (test plan mermaid-js/mermaid#9239, chapter 8:
 * "examples and configuration work as written"). Each fenced `mermaid` block of the pages in
 * `pages.ts` is rendered as the docs site renders it: the plugins it registers (`page.ts`),
 * its config (`securityLevel: 'loose'`), in a column of the site's width and text (`www/`).
 *
 * Checks, all soft so every failure of an example is reported:
 * - renders: no error, and a drawing with a size;
 * - plugins present: no warning that the example needs a plugin or layout the page lacks, so
 *   it is drawn as the site draws it and not as a fallback;
 * - config: no warning that a config key is unknown, removed or ignored, or that front matter
 *   or a directive is malformed; and an example that sets config draws something different
 *   without it, so the config it shows has an effect;
 * - labels: no label's text sticks out of its box (an HTML label's `<foreignObject>`) or out
 *   of the drawing, by more than `SLACK` diagram px;
 * - fonts: no web font failed to load, and every label's font stack names a font the
 *   browser has, not only a generic family.
 *
 * Each example's screenshot and results go to `report/img` and `report/data`, for
 * `build-report.ts`.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { docsSourceLabel, loadExamples, type Example } from './cases.ts';
import { expectedFailure } from './expected.ts';
import { REPORT, TARGET_LABEL } from './target.ts';

/** How far, in diagram px, a label's text may reach past its box before it counts as cut. */
const SLACK = 1;

/** Warning codes that say the config or the way it is written did not work. */
const CONFIG_CODES = [
  'CONFIG_UNKNOWN_KEY',
  'CONFIG_REMOVED_KEY',
  'CONFIG_UNSAFE_VALUE',
  'FRONT_MATTER_IGNORED',
  'YAML_SYNTAX',
  'UNCLOSED_FRONT_MATTER',
  'UNCLOSED_DIRECTIVE',
];
/** Warning codes that say an example needs a plugin or layout the page does not have. */
const isMissingPlugin = (code: string) =>
  code.endsWith('_NOT_INSTALLED') || code === 'LAYOUT_UNKNOWN' || code === 'PLUGIN_SKIPPED';

const isConfigWarning = (code: string) =>
  CONFIG_CODES.includes(code) || code.endsWith('_CONFIG_IGNORED');

/** The config the docs site renders an example with in light mode (`exampleConfig.ts`). */
const DOCS_CONFIG = { securityLevel: 'loose', startOnLoad: false } as const;

interface Warning {
  readonly code: string;
  readonly message: string;
}

/** A label whose text reaches past its box or the drawing. */
interface CutLabel {
  readonly text: string;
  readonly kind: 'html' | 'svg';
  /** How far, in diagram px, on the side it reaches furthest. */
  readonly by: number;
  readonly side: 'top' | 'bottom' | 'left' | 'right';
  readonly fontSize: string;
}

interface Measured {
  readonly ok: boolean;
  readonly error?: string;
  readonly svg: string;
  /** The drawing as mounted, after the plugins' mount hooks: what the config check compares. */
  readonly mounted: string;
  readonly diagramType?: string;
  readonly warnings: readonly Warning[];
  readonly size: readonly [number, number];
  readonly htmlLabels: number;
  readonly svgLabels: number;
  readonly cut: readonly CutLabel[];
  /** Each font stack the labels use, with the family the browser draws it in. */
  readonly fonts: readonly { stack: string; drawnIn: string; generic: boolean }[];
  readonly failedFonts: readonly string[];
}

const EXAMPLES = loadExamples();
const DOCS_SOURCE = docsSourceLabel();

/** Renders `source` into `#out`, mounts it, and measures its labels and fonts. */
function renderAndMeasure(page: Page, source: string, slack: number): Promise<Measured> {
  return page.evaluate(
    async ([src, config, slackPx]) => {
      const m = window.mermaid;
      const out = document.getElementById('out')!;
      out.replaceChildren();
      const empty = {
        svg: '',
        mounted: '',
        warnings: [],
        size: [0, 0] as const,
        htmlLabels: 0,
        svgLabels: 0,
        cut: [],
        fonts: [],
        failedFonts: [],
      };
      let result;
      try {
        m.initialize(config);
        result = await m.render('docs-example', src);
      } catch (e) {
        return { ok: false, error: e instanceof Error ? e.message : String(e), ...empty };
      }
      out.innerHTML = result.svg;
      result.bindFunctions?.(out);
      await document.fonts.ready;
      await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
      const svg = out.querySelector('svg');
      if (!svg)
        return { ok: false, error: 'render() returned no <svg>', ...empty, svg: result.svg };
      const mounted = out.innerHTML;
      const drawing = svg.getBoundingClientRect();

      // How far `inner` reaches past `outer` on each side, in diagram px (`scale` screen px each).
      const reach = (inner: DOMRect, outer: DOMRect, scale: number) => {
        const sides = {
          top: outer.top - inner.top,
          bottom: inner.bottom - outer.bottom,
          left: outer.left - inner.left,
          right: inner.right - outer.right,
        };
        const [side, px] = Object.entries(sides).sort((a, b) => b[1] - a[1])[0]!;
        return { side: side as 'top' | 'bottom' | 'left' | 'right', by: px / scale };
      };
      const round = (n: number) => Math.round(n * 10) / 10;
      const cut: CutLabel[] = [];
      const stacks = new Set<string>();

      const holders = [...svg.querySelectorAll('foreignObject')];
      for (const holder of holders) {
        const wrapper = holder.firstElementChild as HTMLElement | null;
        const text = wrapper?.textContent?.trim();
        if (!wrapper || !text) continue;
        stacks.add(getComputedStyle(wrapper).fontFamily);
        const ctm = holder.getScreenCTM();
        // A rotated label's screen box is not its own, so it cannot be compared this way.
        if (!ctm || Math.abs(ctm.b) > 1e-6 || Math.abs(ctm.c) > 1e-6) continue;
        // The text's own boxes, not the wrapper's: a wrapper may be wider than its text.
        const range = document.createRange();
        range.selectNodeContents(wrapper);
        const r = reach(
          range.getBoundingClientRect(),
          holder.getBoundingClientRect(),
          Math.abs(ctm.d)
        );
        if (r.by > slackPx)
          cut.push({
            text: text.slice(0, 60),
            kind: 'html',
            by: round(r.by),
            side: r.side,
            fontSize: getComputedStyle(wrapper).fontSize,
          });
      }
      const texts = [...svg.querySelectorAll('text')].filter((t) => t.textContent?.trim());
      for (const t of texts) {
        stacks.add(getComputedStyle(t).fontFamily);
        const ctm = t.getScreenCTM();
        const scale = ctm ? Math.hypot(ctm.a, ctm.b) : 1;
        const r = reach(t.getBoundingClientRect(), drawing, scale);
        if (r.by > slackPx)
          cut.push({
            text: t.textContent!.trim().slice(0, 60),
            kind: 'svg',
            by: round(r.by),
            side: r.side,
            fontSize: getComputedStyle(t).fontSize,
          });
      }

      // Which family of a stack the browser draws in: the first named one whose glyphs differ
      // from a generic family's, else the generic family the stack falls back to.
      const ctx = document.createElement('canvas').getContext('2d')!;
      const SAMPLE = 'mmmmmmmmmmwwwwwlli 0123456789 AaBbQq';
      const width = (font: string) => {
        ctx.font = `72px ${font}`;
        return ctx.measureText(SAMPLE).width;
      };
      const GENERIC =
        /^(serif|sans-serif|monospace|cursive|fantasy|system-ui|math|emoji|ui-[a-z-]+)$/;
      const drawnIn = (stack: string) => {
        for (const raw of stack.split(',')) {
          const family = raw.trim().replace(/^["']|["']$/g, '');
          if (GENERIC.test(family)) return { family, generic: true };
          const quoted = `"${family}"`;
          if (
            width(`${quoted}, monospace`) !== width('monospace') ||
            width(`${quoted}, serif`) !== width('serif')
          )
            return { family, generic: false };
        }
        return { family: '(browser default)', generic: true };
      };
      const fonts = [...stacks].map((stack) => {
        const d = drawnIn(stack);
        return { stack, drawnIn: d.family, generic: d.generic };
      });
      const failedFonts = [...document.fonts]
        .filter((f) => f.status === 'error')
        .map((f) => f.family);

      return {
        ok: true,
        svg: result.svg,
        mounted,
        diagramType: result.diagramType,
        warnings: result.warnings.map((w) => ({ code: w.code, message: w.message })),
        size: [Math.round(drawing.width), Math.round(drawing.height)] as const,
        htmlLabels: holders.length,
        svgLabels: texts.length,
        cut,
        fonts,
        failedFonts,
      };
    },
    [source, DOCS_CONFIG, slack] as const
  );
}

/**
 * The drawing of `source` as mounted in `#out`, or undefined when it does not render: what the
 * config check compares. Mounted, not the svg string, because a plugin may apply config when
 * the drawing is mounted (the interactions plugin's step animation).
 */
async function renderMounted(page: Page, source: string): Promise<string | undefined> {
  return page.evaluate(
    async ([src, config]) => {
      const out = document.getElementById('out')!;
      out.replaceChildren();
      try {
        window.mermaid.initialize(config);
        const r = await window.mermaid.render('docs-example', src);
        out.innerHTML = r.svg;
        r.bindFunctions?.(out);
        await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
        return out.innerHTML;
      } catch {
        return undefined;
      }
    },
    [source, DOCS_CONFIG] as const
  );
}

interface Check {
  readonly name: string;
  readonly pass: boolean;
  readonly detail: string;
  /** Why the check is expected to fail (`expected.ts`), when it is. */
  readonly expected?: string;
}

function checksOf(
  example: Example,
  r: Measured,
  withoutConfigSvg: string | undefined | null
): Check[] {
  const configWarnings = r.warnings.filter((w) => isConfigWarning(w.code));
  const missing = r.warnings.filter((w) => isMissingPlugin(w.code));
  const checks: Check[] = [
    {
      name: 'renders',
      pass: r.ok && r.size[0] > 0 && r.size[1] > 0,
      detail: r.ok
        ? `${r.diagramType ?? '?'}, ${r.size[0]} × ${r.size[1]} px`
        : (r.error ?? 'failed'),
    },
    {
      name: 'plugins present',
      pass: missing.length === 0,
      detail: missing.map((w) => `${w.code}: ${w.message}`).join('\n') || 'none missing',
    },
    {
      name: 'config warnings',
      pass: configWarnings.length === 0,
      detail: configWarnings.map((w) => `${w.code}: ${w.message}`).join('\n') || 'none',
    },
  ];
  if (example.withoutConfig !== undefined)
    checks.push({
      name: 'config has an effect',
      pass: r.ok && withoutConfigSvg !== undefined && withoutConfigSvg !== r.mounted,
      detail:
        withoutConfigSvg === undefined
          ? 'the example without its config did not render'
          : withoutConfigSvg === r.mounted
            ? 'the example draws the same without its config'
            : 'the example draws differently without its config',
    });
  checks.push(
    {
      name: 'labels not cut',
      pass: r.ok && r.cut.length === 0,
      detail:
        r.cut
          .map(
            (c) =>
              `"${c.text}" (${c.kind}, ${c.fontSize}) ${c.by} px past its ${c.kind === 'html' ? 'box' : 'drawing'} at the ${c.side}`
          )
          .join('\n') || `${r.htmlLabels} HTML and ${r.svgLabels} SVG labels inside their boxes`,
    },
    {
      name: 'fonts',
      pass: r.ok && r.failedFonts.length === 0 && r.fonts.every((f) => !f.generic),
      detail:
        [
          ...r.failedFonts.map((f) => `web font ${f} failed to load`),
          ...r.fonts.map(
            (f) => `${f.drawnIn}${f.generic ? ' (generic fallback)' : ''} ← ${f.stack}`
          ),
        ].join('\n') || 'no labels',
    }
  );
  return checks;
}

test.describe.configure({ mode: 'parallel' });

for (const example of EXAMPLES) {
  test(`${example.id}: ${example.heading} (${example.page}.md:${example.line})`, async ({
    page,
  }, info) => {
    await page.goto('/index.html');
    await page.waitForFunction(() => window.pageReady);
    const logs: string[] = [];
    page.on(
      'console',
      (m) =>
        (m.type() === 'error' || m.type() === 'warning') && logs.push(`${m.type()}: ${m.text()}`)
    );
    page.on('pageerror', (e) => logs.push(`pageerror: ${e.message}`));

    // Without the config first, so the screenshot and measurements are of the example as written.
    const withoutConfigSvg =
      example.withoutConfig === undefined ? null : await renderMounted(page, example.withoutConfig);
    const r = await renderAndMeasure(page, example.source, SLACK);

    const browser = info.project.name;
    const img = join(REPORT, 'img', browser, `${example.id}.png`);
    mkdirSync(join(REPORT, 'img', browser), { recursive: true });
    if (r.ok) await page.locator('#out').screenshot({ path: img });

    const checks = checksOf(example, r, withoutConfigSvg).map((c) => {
      const expected = expectedFailure(example.id, c.name);
      return expected === undefined ? c : { ...c, expected };
    });
    mkdirSync(join(REPORT, 'data', browser), { recursive: true });
    writeFileSync(
      join(REPORT, 'data', browser, `${example.id}.json`),
      JSON.stringify(
        {
          target: TARGET_LABEL,
          docs: DOCS_SOURCE,
          browser,
          example: { ...example, withoutConfig: example.withoutConfig !== undefined },
          checks,
          warnings: r.warnings,
          cut: r.cut,
          fonts: r.fonts,
          logs,
          img: r.ok ? `img/${browser}/${example.id}.png` : undefined,
        },
        null,
        2
      )
    );
    if (r.ok) await info.attach('screenshot', { path: img, contentType: 'image/png' });

    for (const c of checks) {
      if (c.expected !== undefined) continue;
      expect.soft(c.pass, `${c.name}: ${c.detail}`).toBe(true);
    }
  });
}
