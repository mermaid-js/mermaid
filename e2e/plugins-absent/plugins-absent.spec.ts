/**
 * mermaid-js/mermaid-v13#1636, "Optional plugins: absent, and registered": for each v12
 * feature that v13 moved into a plugin, the diagram is rendered three times:
 *
 * - by v12 (conformance's `mermaid-v12` bundle), with nothing registered, as a v12 page does;
 * - by v13 without the plugin: it must render without the feature, with exactly one warning
 *   of the code the plan names (deprecated aliases beside it are not counted), naming the
 *   package where the plan says so;
 * - by v13 with the plugin registered: the feature is drawn and that warning is gone.
 *
 * Each render's screenshot, warnings and checks are written to `report/data` and `report/img`;
 * `build-report.ts` turns them into `report/index.html` and `report/summary.md`. With
 * `MERMAID_UNDER_TEST` set, v13 is the packages installed in that folder and the report goes to
 * `report-<version>/` (`target.ts`).
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test, type Browser, type Page } from '@playwright/test';
import { CASES, type PluginCase, type PluginKey } from './cases.ts';
import { REPORT, TARGET_LABEL, VERSIONS } from './target.ts';

const HERE = dirname(fileURLToPath(import.meta.url));
// Conformance's `mermaid-v12` dependency, read by path: the repository root does not list it.
const V12_DIR = join(HERE, '../../packages/conformance/node_modules/mermaid-v12');
const V12_BUNDLE = join(V12_DIR, 'dist', 'mermaid.min.js');
const V12_VERSION = (
  JSON.parse(readFileSync(join(V12_DIR, 'package.json'), 'utf8')) as { version: string }
).version;

type Side = 'v12' | 'absent' | 'registered';

interface Check {
  readonly name: string;
  readonly pass: boolean;
  readonly detail?: string;
}

interface Rendered {
  readonly ok: boolean;
  readonly error?: string;
  readonly svg: string;
  readonly text: string;
  readonly foreignObjects: number;
  readonly warnings: readonly { code: string; message: string }[];
}

/** What a rendered flowchart looks like, measured the same way for v12 and v13. */
interface Layout {
  readonly width: number;
  readonly height: number;
  readonly nodes: number;
  readonly edges: number;
  readonly text: string;
  /**
   * The text of each node whose label crosses its shape's border by more than 2 px: partly in,
   * partly out, as clipped or overflowing text is. A label placed wholly outside (an icon
   * shape's label below its frame) does not count.
   */
  readonly overflow: readonly string[];
}

/**
 * Measures the diagram in `#out` in the page. Nodes are `g.node` (and v12's `g.icon-shape` and
 * hand-drawn `g.rough-node`),
 * edges `.flowchart-link` (a path in v12, a group in v13). A node's shape is its largest
 * rect, polygon, path, circle or ellipse outside the label; its label is its `text` (v13) or
 * the content of its `foreignObject` (v12's HTML labels).
 */
function measureLayout(): Layout {
  const svg = document.querySelector('#out svg');
  if (!svg) return { width: 0, height: 0, nodes: 0, edges: 0, text: '', overflow: [] };
  // The diagram's own size: its viewBox, as the page's width does not decide it (an SVG with
  // `width="100%"` in a shrink-to-fit container is 300 px wide whatever it draws).
  const vb = (svg as SVGSVGElement).viewBox.baseVal;
  const box =
    vb && vb.width > 0 ? { width: vb.width, height: vb.height } : svg.getBoundingClientRect();
  const found = [...svg.querySelectorAll('g.node, g.icon-shape, g.rough-node')];
  const nodes = found.filter((n) => !found.some((o) => o !== n && o.contains(n)));
  const area = (r: DOMRect): number => r.width * r.height;
  const overflow: string[] = [];
  for (const n of nodes) {
    const shapes = [...n.querySelectorAll('rect, polygon, path, circle, ellipse')]
      .filter((e) => !e.closest('text, foreignObject, g.label'))
      .map((e) => e.getBoundingClientRect())
      .filter((r) => area(r) > 0);
    if (shapes.length === 0) continue;
    const shape = shapes.reduce((a, b) => (area(b) > area(a) ? b : a));
    for (const l of n.querySelectorAll('text, foreignObject')) {
      const target = l.tagName.toLowerCase() === 'foreignobject' ? (l.firstElementChild ?? l) : l;
      const r = target.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      const inside =
        r.left >= shape.left - 2 &&
        r.right <= shape.right + 2 &&
        r.top >= shape.top - 2 &&
        r.bottom <= shape.bottom + 2;
      const apart =
        r.right <= shape.left + 2 ||
        r.left >= shape.right - 2 ||
        r.bottom <= shape.top + 2 ||
        r.top >= shape.bottom - 2;
      if (!inside && !apart) {
        overflow.push((n.textContent ?? '').trim());
        break;
      }
    }
  }
  return {
    width: Math.round(box.width),
    height: Math.round(box.height),
    nodes: nodes.length,
    edges: svg.querySelectorAll('.flowchart-link').length,
    text: svg.textContent ?? '',
    overflow,
  };
}

const squash = (t: string): string => t.replace(/\s+/g, '');

/** What one render wrote for the report. */
interface Record {
  readonly caseId: string;
  readonly side: Side;
  readonly project: string;
  readonly image: string;
  readonly warnings: readonly { code: string; message: string }[];
  readonly console: readonly string[];
  readonly error?: string;
  readonly checks: readonly Check[];
  /** The diagram as measured (v12 and the fallback). */
  readonly layout?: Layout;
  /** The fallback measured against v12's rendering (the `absent` render only). */
  readonly compare?: readonly Check[];
}

async function openPage(browser: Browser, path: string, logs: string[]): Promise<Page> {
  const page = await browser.newPage({ deviceScaleFactor: 2 });
  page.on('console', (m) => {
    if (m.type() === 'warning' || m.type() === 'error') logs.push(`${m.type()}: ${m.text()}`);
  });
  page.on('pageerror', (e) => logs.push(`pageerror: ${e.message}`));
  await page.route('**/v12/mermaid.min.js', (route) => route.fulfill({ path: V12_BUNDLE }));
  await page.goto(path);
  await page.waitForFunction(
    () => (window as unknown as { pageReady?: boolean }).pageReady === true
  );
  return page;
}

/** Renders `source` with v13 into `#out`, registering `plugin` first when given, and mounts it. */
function renderV13(page: Page, source: string, plugin: PluginKey | undefined): Promise<Rendered> {
  return page.evaluate(
    async ([src, key]) => {
      const m = window.mermaid;
      const p = window.plugins;
      if (key === 'elk') m.registerLayoutLoaders(p.elkLayouts);
      else if (key === 'icons') {
        m.registerIconPacks(p.iconPacks);
        await m.registerExternalDiagrams([p.icons]);
      } else if (key) await m.registerExternalDiagrams([p[key]]);
      const out = document.getElementById('out')!;
      try {
        const r = await m.render('d', src);
        out.innerHTML = r.svg;
        r.bindFunctions?.(out);
        await document.fonts.ready;
        await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
        return {
          ok: true,
          svg: r.svg,
          text: out.querySelector('svg')?.textContent ?? '',
          foreignObjects: out.querySelectorAll('foreignObject').length,
          warnings: r.warnings.map((w) => ({ code: w.code, message: w.message })),
        };
      } catch (e) {
        return { ok: false, error: String(e), svg: '', text: '', foreignObjects: 0, warnings: [] };
      }
    },
    [source, plugin] as const
  );
}

/** Renders `source` with the v12 bundle into `#out`, nothing registered. */
function renderV12(page: Page, source: string): Promise<Rendered> {
  return page.evaluate(async (src) => {
    const m = (
      window as unknown as {
        mermaid: {
          render(
            id: string,
            t: string
          ): Promise<{ svg: string; bindFunctions?: (el: Element) => void }>;
        };
      }
    ).mermaid;
    const out = document.getElementById('out')!;
    try {
      const r = await m.render('d', src);
      out.innerHTML = r.svg;
      r.bindFunctions?.(out);
      await document.fonts.ready;
      await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
      return {
        ok: true,
        svg: r.svg,
        text: out.querySelector('svg')?.textContent ?? '',
        foreignObjects: out.querySelectorAll('foreignObject').length,
        warnings: [],
      };
    } catch (e) {
      return { ok: false, error: String(e), svg: '', text: '', foreignObjects: 0, warnings: [] };
    }
  }, source);
}

function absentChecks(c: PluginCase, r: Rendered): Check[] {
  const codes = r.warnings.map((w) => w.code);
  const aliases = c.deprecatedAliases ?? [];
  const counted = r.warnings.filter((w) => !aliases.includes(w.code));
  const own = r.warnings.filter((w) => c.codes.includes(w.code));
  const checks: Check[] = [
    { name: 'renders', pass: r.ok && r.svg.includes('<svg'), detail: r.error },
    {
      name: aliases.length
        ? `exactly one warning (not counting ${aliases.join(', ')})`
        : 'exactly one warning',
      pass: counted.length === 1,
      detail: `${counted.length}: ${codes.join(', ') || 'none'}`,
    },
    {
      name: `warning code is ${c.codes.join(' or ')}`,
      pass: own.length === 1,
      detail: codes.join(', ') || 'none',
    },
  ];
  if (c.namesPackage)
    checks.push({
      name: `warning names ${c.pkg}`,
      pass: own.some((w) => w.message.includes(c.pkg)),
      detail: own[0]?.message,
    });
  if (c.mountsHtml)
    checks.push({ name: 'labels are SVG text (no <foreignObject>)', pass: r.foreignObjects === 0 });
  if (c.rawText)
    checks.push({
      name: `feature not drawn: "${c.rawText}" shown as written`,
      pass: r.text.includes(c.rawText),
    });
  return checks;
}

/**
 * "The fallback looks acceptable next to v12's rendering, not just 'no error'": the fallback
 * draws the same diagram as v12 (nodes, edges), keeps every label readable, clips no label
 * that v12 does not, and is of a similar size.
 */
function comparisonChecks(c: PluginCase, fallback: Layout, v12: Layout): Check[] {
  const text = squash(fallback.text);
  const missing = c.labels.filter((l) => !text.includes(squash(l)));
  const ratio = (a: number, b: number): number => (b === 0 ? Infinity : a / b);
  const rw = ratio(fallback.width, v12.width);
  const rh = ratio(fallback.height, v12.height);
  const near = (r: number): boolean => r >= 0.5 && r <= 2;
  return [
    {
      name: 'same number of nodes as v12',
      pass: fallback.nodes === v12.nodes,
      detail: `v13 ${fallback.nodes}, v12 ${v12.nodes}`,
    },
    {
      name: 'same number of edges as v12',
      pass: fallback.edges === v12.edges,
      detail: `v13 ${fallback.edges}, v12 ${v12.edges}`,
    },
    {
      name: 'every label stays readable',
      pass: missing.length === 0,
      detail: missing.length
        ? `missing: ${missing.join(' | ')}`
        : `${c.labels.length} labels found`,
    },
    {
      name: 'no label sticks out of its node more than in v12',
      pass: fallback.overflow.length <= v12.overflow.length,
      detail: `v13 ${fallback.overflow.length}${fallback.overflow.length ? ` (${fallback.overflow.join(' | ')})` : ''}, v12 ${v12.overflow.length}${v12.overflow.length ? ` (${v12.overflow.join(' | ')})` : ''}`,
    },
    {
      name: 'size within 0.5–2× of v12',
      pass: near(rw) && near(rh),
      detail: `v13 ${fallback.width}×${fallback.height}, v12 ${v12.width}×${v12.height} (×${rw.toFixed(2)}, ×${rh.toFixed(2)})`,
    },
  ];
}

function registeredChecks(c: PluginCase, r: Rendered, absent: Rendered): Check[] {
  const gone = [...c.codes, ...(c.deprecatedAliases ?? [])];
  const left = r.warnings.filter((w) => gone.includes(w.code));
  const checks: Check[] = [
    { name: 'renders', pass: r.ok && r.svg.includes('<svg'), detail: r.error },
    {
      name: `no ${gone.join(' / ')} warning`,
      pass: left.length === 0,
      detail: r.warnings.map((w) => w.code).join(', ') || 'no warnings',
    },
    { name: 'drawing differs from the render without the plugin', pass: r.svg !== absent.svg },
  ];
  if (c.mountsHtml)
    checks.push({
      name: 'labels mounted as HTML (<foreignObject>)',
      pass: r.foreignObjects > 0,
      detail: `${r.foreignObjects}`,
    });
  if (c.rawText)
    checks.push({
      name: `feature drawn: no "${c.rawText}" left as text`,
      pass: !r.text.includes(c.rawText),
    });
  return checks;
}

function write(record: Record): void {
  mkdirSync(join(REPORT, 'data', record.project), { recursive: true });
  writeFileSync(
    join(REPORT, 'data', record.project, `${record.caseId}__${record.side}.json`),
    JSON.stringify(record, null, 2)
  );
}

test.describe('optional plugins: absent, and registered (mermaid-v13#1636)', () => {
  test.beforeAll(() => {
    mkdirSync(REPORT, { recursive: true });
    writeFileSync(
      join(REPORT, 'meta.json'),
      JSON.stringify({ v12: V12_VERSION, target: TARGET_LABEL, versions: VERSIONS }, null, 2)
    );
  });

  for (const c of CASES) {
    test(`${c.id}: ${c.pkg}`, async ({ browser }, info) => {
      const project = info.project.name;
      const shoot = async (page: Page, side: Side): Promise<string> => {
        const image = join('img', project, `${c.id}__${side}.png`);
        mkdirSync(join(REPORT, 'img', project), { recursive: true });
        const body = await page.locator('#out').screenshot({ path: join(REPORT, image) });
        await info.attach(`${c.id} – ${side}`, { body, contentType: 'image/png' });
        return image;
      };

      // v12, as a v12 page renders it.
      const v12Logs: string[] = [];
      const v12Page = await openPage(browser, '/v12.html', v12Logs);
      const v12 = await renderV12(v12Page, c.source);
      const v12Layout = await v12Page.evaluate(measureLayout);
      write({
        caseId: c.id,
        side: 'v12',
        project,
        image: await shoot(v12Page, 'v12'),
        warnings: [],
        console: v12Logs,
        error: v12.error,
        checks: [{ name: 'renders', pass: v12.ok, detail: v12.error }],
        layout: v12Layout,
      });
      await v12Page.close();

      // v13 without the plugin.
      const absentLogs: string[] = [];
      const absentPage = await openPage(browser, '/index.html', absentLogs);
      const absent = await renderV13(absentPage, c.source, undefined);
      const aChecks = absentChecks(c, absent);
      const absentLayout = await absentPage.evaluate(measureLayout);
      const compare = comparisonChecks(c, absentLayout, v12Layout);
      write({
        caseId: c.id,
        side: 'absent',
        project,
        image: await shoot(absentPage, 'absent'),
        warnings: absent.warnings,
        console: absentLogs,
        error: absent.error,
        checks: aChecks,
        layout: absentLayout,
        compare,
      });
      await absentPage.close();

      // v13 with the plugin registered.
      const regLogs: string[] = [];
      const regPage = await openPage(browser, '/index.html', regLogs);
      const registered = await renderV13(regPage, c.source, c.plugin);
      const rChecks = registeredChecks(c, registered, absent);
      write({
        caseId: c.id,
        side: 'registered',
        project,
        image: await shoot(regPage, 'registered'),
        warnings: registered.warnings,
        console: regLogs,
        error: registered.error,
        checks: rChecks,
      });
      await regPage.close();

      await info.attach(`${c.id} – warnings`, {
        body: JSON.stringify({ absent: absent.warnings, registered: registered.warnings }, null, 2),
        contentType: 'application/json',
      });
      for (const check of [
        ...aChecks.map((k) => ['without', k] as const),
        ...compare.map((k) => ['next to v12, without', k] as const),
        ...rChecks.map((k) => ['with', k] as const),
      ])
        expect
          .soft(
            check[1].pass,
            `${check[0]} the plugin: ${check[1].name} (${check[1].detail ?? ''})`
          )
          .toBe(true);
    });
  }
});
