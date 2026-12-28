import { assertInert } from '@mermaid-js/core/svg';
import { validateLayout } from '@mermaid-js/core/layout';
import type { Dir, LayoutModelNode, Point, Side } from '@mermaid-js/core/layout';
import { Diagnostics } from '@mermaid-js/core/parser-kit';
import { describe, expect, it } from 'vitest';
import type { JsonModel } from '../model.ts';
import { aliasEdgeId, edgeId } from '../layout/layout.ts';
import { parseYamlDiagram } from '../parser/yaml.ts';
import { StyleStatements } from '../parser/styles.ts';
import { renderJsonForTest, type RenderedJson } from './harness.ts';

/** The literal colours of redux-color, the theme the type was drawn for (D795). */
const LITERAL = { cssVariables: false, config: { theme: 'redux-color' } } as const;
type RawGlob = (
  pattern: string,
  options: { query: '?raw'; import: 'default'; eager: true }
) => Readonly<Record<string, string>>;
const YAML_E2E_SOURCES = (import.meta as ImportMeta & { glob: RawGlob }).glob(
  '../../../../e2e/diagrams/yaml/**/*.mmd',
  { query: '?raw', import: 'default', eager: true }
);
const all = (svg: string, re: RegExp): RegExpMatchArray[] => [...svg.matchAll(re)];
const tspansOf = (svg: string, cls: string): string[] => {
  const m = new RegExp(`<text class="${cls}"[^>]*>(.*?)</text>`).exec(svg);
  if (!m) return [];
  return all(m[1]!, /<tspan[^>]*>([^<]*)<\/tspan>/g).map((t) => t[1]!);
};

describe('YAML block scalars and values (#1629, D869)', () => {
  it('draws literal block scalars (|, |-, |+) with their line breaks in their row', async () => {
    const src = [
      'yaml',
      'clip: |',
      '  first line',
      '  second line',
      'strip: |-',
      '  alpha',
      '  omega',
      'keep: |+',
      '  top',
      '',
      'gapped: |',
      '  above',
      '',
      '  below',
      'indented: |',
      '  base',
      '    child',
      'tabbed: |',
      '  a\tb',
      '  c',
      'short: ok',
      '',
    ].join('\n');

    const { svg, layout } = await renderJsonForTest(src, LITERAL);
    const rows = layout.json!.boxes[0]!.rows;

    expect(rows[0]!.value.lines.map((l) => l[0]!.text)).toEqual(['first line', 'second line']);
    expect(rows[1]!.value.lines.map((l) => l[0]!.text)).toEqual(['alpha', 'omega']);
    expect(rows[2]!.value.lines.map((l) => l[0]!.text)).toEqual(['top', '']);
    expect(rows[3]!.value.lines.map((l) => l[0]!.text)).toEqual(['above', '', 'below']);
    expect(rows[4]!.value.lines.map((l) => l[0]!.text)).toEqual(['base', '  child']);
    expect(rows[5]!.value.lines.map((l) => l[0]!.text)).toEqual([String.raw`a\tb`, 'c']);
    expect(rows[6]!.value.lines.map((l) => l[0]!.text)).toEqual(['ok']);

    // Multi-line rows grow taller than single-line rows.
    expect(rows[0]!.height).toBeGreaterThan(rows[6]!.height);
    expect(rows[3]!.height).toBeGreaterThan(rows[0]!.height);

    // Every line of the literal block becomes its own <tspan> inside the row's <text>.
    const multiTexts = all(svg, /<text class="json-value json-string"[^>]*>.*?<\/text>/g);
    expect(multiTexts[0]![0]).toContain('<tspan');
    expect(all(multiTexts[0]![0], /<tspan/g)).toHaveLength(2);
    expect(multiTexts[3]![0]).toMatch(/<tspan[^>]*>above<\/tspan>/);
    expect(multiTexts[3]![0]).toMatch(/<tspan[^>]*>below<\/tspan>/);
    expect(multiTexts[4]![0]).toContain('xml:space="preserve"');
    expect(multiTexts[4]![0]).toContain('  child');
    assertInert(svg);
  });

  it('draws a keep-chomped block scalar at EOF without an extra blank row (#9560)', async () => {
    const src = ['yaml', 'hello: |+', '  world', ''].join('\n');
    const { svg, layout } = await renderJsonForTest(src, LITERAL);
    expect(layout.json!.boxes[0]!.rows[0]!.value.lines.map((l) => l[0]!.text)).toEqual(['world']);
    expect(all(svg, /<text class="json-value json-string"[^>]*>.*?<\/text>/g)).toHaveLength(1);
    assertInert(svg);
  });

  it('wraps each line of a literal block on top of its line breaks at json.maxValueWidth', async () => {
    const longLine = 'the quick brown fox jumps over the lazy dog and keeps running';
    const src = [
      'yaml',
      'a:',
      '  k: 1',
      'note: |',
      `  ${longLine}`,
      '  short line',
      'b:',
      '  k: 2',
      '',
    ].join('\n');

    const { svg, layout } = await renderJsonForTest(src, {
      config: { json: { maxValueWidth: 120 } },
    });
    const [root] = layout.json!.boxes;
    const noteRow = root!.rows[1]!;
    const lines = noteRow.value.lines.map((l) => l[0]!.text);
    expect(lines.length).toBeGreaterThan(2);
    expect(lines.at(-1)).toBe('short line');
    expect(lines.slice(0, -1).join(' ')).toBe(longLine);
    expect(noteRow.value.width).toBeLessThanOrEqual(120);

    // Summary port offsets remain centred on their own rows.
    for (const idx of [0, 2]) {
      const r = root!.rows[idx]!;
      const edge = layout.edges.get(`edge:${r.row.children![0]}`)!;
      expect(edge.points[0]!.y - (layout.nodes.get(root!.id)!.y - root!.height / 2)).toBeCloseTo(
        r.y + r.height / 2,
        3
      );
    }
    expect(tspansOf(svg, 'json-value json-string').length).toBeGreaterThan(2);
    assertInert(svg);
  });

  it('draws folded block scalars (>) as YAML folds them and wraps at maxValueWidth', async () => {
    const src = [
      'yaml',
      'folded: >-',
      '  the quick brown fox',
      '  jumps over the lazy dog',
      '  and keeps running',
      '',
    ].join('\n');

    const wide = await renderJsonForTest(src, { config: { json: { maxValueWidth: 2000 } } });
    const narrow = await renderJsonForTest(src, { config: { json: { maxValueWidth: 120 } } });

    expect(wide.layout.json!.boxes[0]!.rows[0]!.value.lines.map((l) => l[0]!.text)).toEqual([
      'the quick brown fox jumps over the lazy dog and keeps running',
    ]);
    const wrappedLines = narrow.layout.json!.boxes[0]!.rows[0]!.value.lines.map((l) => l[0]!.text);
    expect(wrappedLines.length).toBeGreaterThan(1);
    expect(wrappedLines.join(' ')).toBe(
      'the quick brown fox jumps over the lazy dog and keeps running'
    );
    expect(narrow.layout.json!.boxes[0]!.rows[0]!.value.width).toBeLessThanOrEqual(120);
  });

  it('draws numbers as written, JSON-schema booleans/nulls, and hex colour swatches', async () => {
    const src = [
      'yaml',
      'float: 1.0',
      'sci: 1e3',
      'hex: 0x1F',
      'oct: 0o755',
      'inf: .inf',
      'ninf: -.inf',
      'nan: .nan',
      'yesBool: true',
      'noBool: false',
      'nil: ~',
      'empty:',
      'quotedNum: "1.0"',
      'brand: "#3b82f6"',
      'short: "#f90"',
      'literalHex: |',
      '  #10b981',
      '',
    ].join('\n');

    const { svg } = await renderJsonForTest(src, LITERAL);
    const numTexts = all(svg, /<text class="json-value json-number"[^>]*>([^<]*)<\/text>/g).map(
      (m) => m[1]
    );
    expect(numTexts).toEqual(['1.0', '1e3', '0x1F', '0o755', '.inf', '-.inf', '.nan']);

    const boolTexts = all(svg, /<text class="json-value json-boolean"[^>]*>([^<]*)<\/text>/g).map(
      (m) => m[1]
    );
    expect(boolTexts).toEqual(['true', 'false']);

    const nullTexts = all(svg, /<text class="json-value json-null"[^>]*>([^<]*)<\/text>/g).map(
      (m) => [m[0], m[1]]
    );
    expect(nullTexts).toHaveLength(2);
    expect(nullTexts[0]![1]).toBe('null');
    expect(nullTexts[0]![0]).toContain('font-style="italic"');
    expect(nullTexts[1]![1]).toBe('null');

    const swatches = all(svg, /<rect class="json-swatch"[^>]*>/g).map((m) => m[0]);
    expect(swatches).toHaveLength(3);
    expect(swatches[0]).toContain('fill="#3b82f6"');
    expect(swatches[1]).toContain('fill="#f90"');
    expect(swatches[2]).toContain('fill="#10b981"');
    assertInert(svg);
  });

  it('keeps JSON string escapes as single-line \\n unchanged', async () => {
    const { svg } = await renderJsonForTest('json\n{ "a": "x\\ny" }', LITERAL);
    expect(svg).toContain('>x\\ny</text>');
    expect(svg).not.toContain('<tspan');
  });
});

function rowMarkup(svg: string, id: string): string {
  const start = svg.indexOf(`<g class="json-row" data-id="${id}"`);
  expect(start, id).toBeGreaterThanOrEqual(0);
  const rest = svg.slice(start + 1);
  const next = rest.search(/<g class="json-(?:row|box)" /);
  return svg.slice(start, next < 0 ? undefined : start + 1 + next);
}

describe('YAML alias rendering, scalars, empty collections, fan-out, and folding (#1632, D870)', () => {
  it('draws a dashed edge from a collection alias row port to the anchored box, drawing the box once', async () => {
    const src = [
      'yaml',
      'services:',
      '  db: &db',
      '    image: postgres',
      '  replica: *db',
      '',
    ].join('\n');
    const { svg, layout } = await renderJsonForTest(src, LITERAL);
    expect(all(svg, /<g class="json-box" data-id="services\.db"/g)).toHaveLength(1);
    expect(all(svg, /<g class="json-box"/g)).toHaveLength(3);

    const replica = rowMarkup(svg, 'services.replica');
    expect(replica).toContain('>*db</text>');
    expect(replica).toContain('json-alias');
    expect(all(replica, /class="json-port"/g)).toHaveLength(1);

    const aliasEdges = all(svg, /<path class="json-edge json-alias"[^>]*>/g).map((m) => m[0]);
    expect(aliasEdges).toHaveLength(1);
    expect(aliasEdges[0]).toContain('stroke-dasharray=');
    // Uses existing jsonEdgeColor (same stroke as tree edges).
    const treeEdges = all(svg, /<path class="json-edge"[^>]*>/g).map((m) => m[0]);
    const strokeOf = (el: string) => /stroke="([^"]*)"/.exec(el)?.[1];
    expect(strokeOf(aliasEdges[0]!)).toBe(strokeOf(treeEdges[0]!));

    expect(layout.json!.boxes.find((b) => b.id === 'services')!.rows[1]!.row.aliases).toEqual([
      'services.db',
    ]);
    assertInert(svg);
  });

  it('shows scalar and empty collection aliases with *name marker and draws no edge or port', async () => {
    const src = [
      'yaml',
      's: &s hello',
      'emptyStr: &es ""',
      'num: &n 0x1F',
      'flag: &b true',
      'nil: &z ~',
      'brand: &sw "#3b82f6"',
      'lit: &l |',
      '  line 1',
      '  line 2',
      'emptyObj: &eo {}',
      'emptyArr: &ea []',
      'useS: *s',
      'useEs: *es',
      'useN: *n',
      'useB: *b',
      'useZ: *z',
      'useSw: *sw',
      'useL: *l',
      'useEo: *eo',
      'useEa: *ea',
      '',
    ].join('\n');
    const { svg, layout } = await renderJsonForTest(src, LITERAL);
    expect(all(svg, /<path class="json-edge/g)).toHaveLength(0);
    expect(all(svg, /class="json-port"/g)).toHaveLength(0);
    expect(all(svg, /<g class="json-box"/g)).toHaveLength(1);

    expect(rowMarkup(svg, 'useS')).toContain('>hello (*s)</text>');
    expect(rowMarkup(svg, 'useEs')).toContain('>(*es)</text>');
    expect(rowMarkup(svg, 'useN')).toContain('>0x1F (*n)</text>');
    expect(rowMarkup(svg, 'useB')).toContain('>true (*b)</text>');
    const zRow = rowMarkup(svg, 'useZ');
    expect(zRow).toContain('>null (*z)</text>');
    expect(zRow).toContain('font-style="italic"');
    const swRow = rowMarkup(svg, 'useSw');
    expect(swRow).toContain('>#3b82f6 (*sw)</text>');
    expect(swRow).toContain('class="json-swatch"');
    const lRow = rowMarkup(svg, 'useL');
    expect(lRow).toContain('>line 1</tspan>');
    expect(lRow).toContain('>line 2 (*l)</tspan>');
    expect(rowMarkup(svg, 'useEo')).toContain('>{ } (*eo)</text>');
    expect(rowMarkup(svg, 'useEa')).toContain('>[ ] (*ea)</text>');
    expect(layout.edges.size).toBe(0);
    assertInert(svg);
  });

  it('fans out dashed alias edges from one port when aliasing a fan-out array', async () => {
    const src = ['yaml', 'items: &list', '  - a: 1', '  - b: 2', 'copy: *list', ''].join('\n');
    const { svg, layout } = await renderJsonForTest(src, LITERAL);
    expect(all(svg, /<g class="json-box"/g)).toHaveLength(3);
    const copyRow = rowMarkup(svg, 'copy');
    expect(copyRow).toContain('>*list</text>');
    expect(all(copyRow, /class="json-port"/g)).toHaveLength(1);
    expect(all(svg, /<path class="json-edge json-alias"[^>]*>/g)).toHaveLength(2);
    expect(layout.json!.boxes[0]!.rows[1]!.row.aliases).toEqual(['items[0]', 'items[1]']);
  });

  it('targets a nested fan-out box directly when open or stub-folded (#1632)', async () => {
    const body = [
      'matrix:',
      '  - &row0',
      '    - a: 1',
      '    - b: 2',
      '  - - c: 3',
      'copy: *row0',
      '',
    ].join('\n');

    const open = await renderJsonForTest(`yaml\n${body}`, LITERAL);
    const openCopyRow = open.layout.json!.boxes[0]!.rows[1]!;
    expect(openCopyRow.row.aliases).toEqual(['matrix[0]']);
    expect(all(rowMarkup(open.svg, 'copy'), /class="json-port"/g)).toHaveLength(1);
    expect(all(open.svg, /<path class="json-edge json-alias"[^>]*>/g)).toHaveLength(1);
    expect(open.layout.edges.has(aliasEdgeId('copy', 'matrix[0]'))).toBe(true);

    const folded = await renderJsonForTest(`yaml\nmatrix[0]@{ view: collapsed }\n${body}`, LITERAL);
    expect(folded.layout.nodes.has('matrix[0]')).toBe(true);
    expect(folded.layout.nodes.has('matrix[0][0]')).toBe(false);
    expect(folded.layout.nodes.has('matrix[0][1]')).toBe(false);
    const stubCopyRow = folded.layout.json!.boxes[0]!.rows[1]!;
    expect(stubCopyRow.row.aliases).toEqual(['matrix[0]']);
    expect(all(rowMarkup(folded.svg, 'copy'), /class="json-port"/g)).toHaveLength(1);
    expect(all(folded.svg, /<path class="json-edge json-alias"[^>]*>/g)).toHaveLength(1);
    expect(folded.layout.edges.has(aliasEdgeId('copy', 'matrix[0]'))).toBe(true);
  });

  it('hides alias edges into a folded subtree while keeping the *name marker on the alias row', async () => {
    const src = [
      'yaml',
      'services:',
      '  db: &db',
      '    image: postgres',
      'other: *db',
      'items: &list',
      '  - a: 1',
      '  - b: 2',
      'copy: *list',
      '',
    ].join('\n');
    const { model } = parseYamlDiagram(src);

    // 1. Fold via collapseDepth: 1 -> `services.db` (depth 2) is folded, while `items[0]`/`[1]` (depth 1) stay open.
    const byDepth = await renderJsonForTest(model, {
      cssVariables: false,
      config: { json: { collapseDepth: 1 } },
    });
    expect(byDepth.layout.nodes.has('services.db')).toBe(false);
    const otherAtDepth1 = rowMarkup(byDepth.svg, 'other');
    expect(otherAtDepth1).toContain('>*db</text>');
    expect(all(otherAtDepth1, /class="json-port"/g)).toHaveLength(0);
    expect(all(otherAtDepth1, /json-collapsed/g)).toHaveLength(0);
    expect(all(byDepth.svg, /<path class="json-edge json-alias"[^>]*>/g)).toHaveLength(2);

    // 2. Fold an ancestor (`services`) and the fan-out array (`items`) explicitly -> all alias edges hidden.
    const foldedBoth = await renderJsonForTest(
      { ...model, folded: ['services', 'items'] },
      LITERAL
    );
    expect(all(foldedBoth.svg, /<path class="json-edge json-alias"[^>]*>/g)).toHaveLength(0);
    expect(all(rowMarkup(foldedBoth.svg, 'other'), /class="json-port"/g)).toHaveLength(0);
    expect(rowMarkup(foldedBoth.svg, 'other')).toContain('>*db</text>');
    expect(all(rowMarkup(foldedBoth.svg, 'copy'), /class="json-port"/g)).toHaveLength(0);
    expect(rowMarkup(foldedBoth.svg, 'copy')).toContain('>*list</text>');

    // 3. Fold only one fan-out item (`items[0]`) -> stub stays drawn, so `copy` keeps both dashed edges.
    const stubbed = await renderJsonForTest({ ...model, folded: ['items[0]'] }, LITERAL);
    expect(stubbed.layout.nodes.has('items[0]')).toBe(true);
    expect(all(stubbed.svg, /<path class="json-edge json-alias"[^>]*>/g)).toHaveLength(3);
  });

  it('does not follow paths through an alias and styles only the alias row itself', async () => {
    const src = ['yaml', 'db: &db', '  image: postgres', 'replica: *db', ''].join('\n');
    const { model } = parseYamlDiagram(src);
    const styles = new StyleStatements();
    styles.define(['hot'], ['fill:#fff5ad', 'stroke:#ca8a04']);
    styles.name({
      path: 'replica',
      text: 'replica',
      range: { start: 0, end: 7 },
      className: 'hot',
    });
    styles.name({
      path: 'replica.image',
      text: 'replica.image',
      range: { start: 0, end: 13 },
      className: 'hot',
    });
    styles.fold({
      path: 'replica',
      text: 'replica',
      range: { start: 0, end: 7 },
      view: 'collapsed',
    });
    const diag = new Diagnostics();
    const resolved = styles.resolve(model.root, diag);
    expect(diag.list.map((d) => [d.code, d.severity])).toEqual([
      ['JSON_PATH_UNKNOWN', 'warning'],
      ['JSON_PATH_UNKNOWN', 'warning'],
    ]);
    expect(resolved.folded).toEqual([]);
    const rendered = await renderJsonForTest({ ...model, ...resolved }, LITERAL);
    const replicaRow = rowMarkup(rendered.svg, 'replica');
    expect(replicaRow).toContain('class="json-row-bkg"');
    expect(replicaRow).toContain('fill="#fff5ad"');
    // The anchored box `db` is untouched by styling on `replica`.
    expect(rendered.svg.match(/class="json-row-bkg"/g)).toHaveLength(1);
  });

  it('integrates YAML pre-body statements (direction, style, @{ view: collapsed }) with aliases (#1628, #1632)', async () => {
    const src = [
      'yaml',
      'direction TB',
      'services@{ view: collapsed }',
      'style replica fill:#fff5ad',
      'style replica.image fill:#fecaca',
      'replica@{ view: collapsed }',
      'services:',
      '  db: &db',
      '    image: postgres',
      'replica: *db',
      '',
    ].join('\n');
    const parsed = parseYamlDiagram(src);
    expect(parsed.model.direction).toBe('TB');
    expect(parsed.model.folded).toEqual(['services']);
    expect(parsed.model.warnings.map((w) => [w.code, w.message])).toEqual([
      ['JSON_PATH_UNKNOWN', expect.stringContaining('`replica`')],
      ['JSON_PATH_UNKNOWN', expect.stringContaining('`replica.image`')],
    ]);

    const rendered = await renderJsonForTest(parsed.model, LITERAL);
    expect(rendered.layout.nodes.has('services')).toBe(false);
    expect(all(rendered.svg, /<path class="json-edge json-alias"[^>]*>/g)).toHaveLength(0);
    const replicaRow = rowMarkup(rendered.svg, 'replica');
    expect(replicaRow).toContain('>*db</text>');
    expect(all(replicaRow, /class="json-port"/g)).toHaveLength(0);
    expect(replicaRow).toContain('fill="#fff5ad"');
  });
});

const ALL_DIRS: readonly Dir[] = ['LR', 'RL', 'TB', 'BT'];

function portPointOn(b: LayoutModelNode, side: Side, offset: number): Point {
  const l = b.x - b.width / 2;
  const t = b.y - b.height / 2;
  if (side === 'left') return { x: l, y: t + offset };
  if (side === 'right') return { x: l + b.width, y: t + offset };
  if (side === 'top') return { x: l + offset, y: t };
  return { x: l + offset, y: t + b.height };
}

function outwardDir(side: Side): Point {
  if (side === 'left') return { x: -1, y: 0 };
  if (side === 'right') return { x: 1, y: 0 };
  if (side === 'top') return { x: 0, y: -1 };
  return { x: 0, y: 1 };
}

/** Whether segment `a->b` enters box `n` (ignoring an endpoint touching `n`'s border). */
function segmentHitsBox(a: Point, b: Point, n: LayoutModelNode, allowTouch: boolean): boolean {
  const pad = allowTouch ? -0.5 : 0.5;
  const x0 = n.x - n.width / 2 - pad;
  const x1 = n.x + n.width / 2 + pad;
  const y0 = n.y - n.height / 2 - pad;
  const y1 = n.y + n.height / 2 + pad;
  return (
    Math.min(a.x, b.x) < x1 &&
    Math.max(a.x, b.x) > x0 &&
    Math.min(a.y, b.y) < y1 &&
    Math.max(a.y, b.y) > y0
  );
}

const signEps = (v: number): number => (Math.abs(v) < 1e-6 ? 0 : Math.sign(v));

function collinearOverlap(aPts: readonly Point[], bPts: readonly Point[]): number {
  let maxOverlap = 0;
  for (let i = 0; i + 1 < aPts.length; i++) {
    const u = aPts[i]!;
    const v = aPts[i + 1]!;
    const uFlat = Math.abs(u.y - v.y) < 1e-4;
    for (let j = 0; j + 1 < bPts.length; j++) {
      const p = bPts[j]!;
      const q = bPts[j + 1]!;
      const pFlat = Math.abs(p.y - q.y) < 1e-4;
      if (uFlat !== pFlat) continue;
      const perp = uFlat ? Math.abs(u.y - p.y) : Math.abs(u.x - p.x);
      if (perp >= 3) continue;
      const ov = uFlat
        ? Math.min(Math.max(u.x, v.x), Math.max(p.x, q.x)) -
          Math.max(Math.min(u.x, v.x), Math.min(p.x, q.x))
        : Math.min(Math.max(u.y, v.y), Math.max(p.y, q.y)) -
          Math.max(Math.min(u.y, v.y), Math.min(p.y, q.y));
      if (ov > maxOverlap) maxOverlap = ov;
    }
  }
  return maxOverlap;
}

function parseSvgPathPoints(d: string): Point[] {
  return [...d.matchAll(/[ML](-?[\d.]+),(-?[\d.]+)/g)].map((m) => ({
    x: Number(m[1]),
    y: Number(m[2]),
  }));
}

function assertSvgEdgesDistinctFromAliases(svg: string, label: string): void {
  const solid = all(svg, /<path class="json-edge"[^>]*d="([^"]*)"/g).map((m) =>
    parseSvgPathPoints(m[1]!)
  );
  const aliases = all(svg, /<path class="json-edge json-alias"[^>]*d="([^"]*)"/g).map((m) =>
    parseSvgPathPoints(m[1]!)
  );
  for (let ai = 0; ai < aliases.length; ai++) {
    for (let si = 0; si < solid.length; si++) {
      expect(
        collinearOverlap(aliases[ai]!, solid[si]!),
        `${label} SVG alias #${ai} shares lane with solid #${si}`
      ).toBeLessThanOrEqual(1e-4);
    }
  }
}

function verifyAllRoutesAndPorts(r: RenderedJson, dir: Dir, label: string): void {
  const { graph, boxes } = r.layout.json!;
  const viewById = new Map(boxes.map((b) => [b.id, b]));
  expect(validateLayout(graph, r.layout), label).toEqual([]);

  const targetPortsByBoxSide = new Map<string, number[]>();
  const solidEdges: { id: string; pts: readonly Point[] }[] = [];
  const aliasEdges: { id: string; pts: readonly Point[] }[] = [];

  for (const e of graph.edges) {
    const route = r.layout.edges.get(e.id)!;
    const pts = route.points;
    const isAlias = e.id.startsWith('alias:');
    (isAlias ? aliasEdges : solidEdges).push({ id: e.id, pts });
    const src = r.layout.nodes.get(e.source)!;
    const tgt = r.layout.nodes.get(e.target)!;
    const srcView = viewById.get(e.source)!;
    const tgtView = viewById.get(e.target)!;

    // 1. Every segment must be orthogonal and never double back 180°.
    let prevDir: Point | undefined;
    for (let i = 0; i + 1 < pts.length; i++) {
      const u = pts[i]!;
      const v = pts[i + 1]!;
      const dx = v.x - u.x;
      const dy = v.y - u.y;
      expect(Math.abs(dx) < 1e-6 || Math.abs(dy) < 1e-6, `${label} ${e.id} seg ${i}`).toBe(true);
      if (Math.hypot(dx, dy) > 1e-6) {
        const cur = { x: signEps(dx), y: signEps(dy) };
        if (prevDir) {
          expect(cur.x * prevDir.x + cur.y * prevDir.y, `${label} ${e.id} backtrack`).not.toBe(-1);
        }
        prevDir = cur;
      }
      // 2. Never route through any box (middle segments must clear source & target too!).
      for (const [id, box] of r.layout.nodes) {
        const isEndTouch =
          (i === 0 && id === e.source) || (i + 1 === pts.length - 1 && id === e.target);
        expect(segmentHitsBox(u, v, box, isEndTouch), `${label} ${e.id} seg ${i} hits ${id}`).toBe(
          false
        );
      }
      // 2b. Never self-cross or overlap non-adjacent segments.
      for (let j = i + 2; j + 1 < pts.length; j++) {
        const p = pts[j]!;
        const q = pts[j + 1]!;
        const overlapsX =
          Math.max(Math.min(u.x, v.x), Math.min(p.x, q.x)) <=
          Math.min(Math.max(u.x, v.x), Math.max(p.x, q.x)) + 1e-6;
        const overlapsY =
          Math.max(Math.min(u.y, v.y), Math.min(p.y, q.y)) <=
          Math.min(Math.max(u.y, v.y), Math.max(p.y, q.y)) + 1e-6;
        expect(overlapsX && overlapsY, `${label} ${e.id} self-cross seg ${i} & ${j}`).toBe(false);
      }
    }

    // 3. Exact source and target port positions and outward/inward leg directions.
    const row = srcView.rows.find(
      (rv) =>
        (Boolean(rv.row.children?.includes(e.target)) && edgeId(e.target) === e.id) ||
        (Boolean(rv.row.aliases?.includes(e.target)) && aliasEdgeId(rv.row.ast, e.target) === e.id)
    )!;
    expect(row, `${label} ${e.id} row`).toBeDefined();
    const expectedStart = portPointOn(src, route.ports.source, row.y + row.height / 2);
    expect(pts[0]!.x, `${label} ${e.id} start.x`).toBeCloseTo(expectedStart.x, 4);
    expect(pts[0]!.y, `${label} ${e.id} start.y`).toBeCloseTo(expectedStart.y, 4);

    const expectedTargetSide: Side =
      dir === 'TB' ? 'top' : dir === 'BT' ? 'bottom' : dir === 'LR' ? 'left' : 'right';
    expect(route.ports.target, `${label} ${e.id} target side`).toBe(expectedTargetSide);
    const endPt = pts.at(-1)!;
    if (isAlias) {
      const horizSide = expectedTargetSide === 'top' || expectedTargetSide === 'bottom';
      const border = horizSide
        ? tgt.y + (expectedTargetSide === 'top' ? -tgt.height : tgt.height) / 2
        : tgt.x + (expectedTargetSide === 'left' ? -tgt.width : tgt.width) / 2;
      const sideMin = horizSide ? tgt.x - tgt.width / 2 : tgt.y - tgt.height / 2;
      const sideMax = horizSide ? tgt.x + tgt.width / 2 : tgt.y + tgt.height / 2;
      expect(horizSide ? endPt.y : endPt.x, `${label} ${e.id} end border`).toBeCloseTo(border, 4);
      const along = horizSide ? endPt.x : endPt.y;
      expect(along, `${label} ${e.id} end > min`).toBeGreaterThan(sideMin);
      expect(along, `${label} ${e.id} end < max`).toBeLessThan(sideMax);
    } else {
      const tgtOff =
        dir === 'TB' || dir === 'BT'
          ? tgtView.width / 2
          : tgtView.headerHeight > 0
            ? tgtView.headerHeight / 2
            : tgtView.height / 2;
      const expectedEnd = portPointOn(tgt, expectedTargetSide, tgtOff);
      expect(endPt.x, `${label} ${e.id} end.x`).toBeCloseTo(expectedEnd.x, 4);
      expect(endPt.y, `${label} ${e.id} end.y`).toBeCloseTo(expectedEnd.y, 4);
    }
    const alongPort =
      expectedTargetSide === 'top' || expectedTargetSide === 'bottom' ? endPt.x : endPt.y;
    const key = `${e.target}:${expectedTargetSide}`;
    const seen = targetPortsByBoxSide.get(key) ?? [];
    for (const prevPort of seen) {
      expect(
        Math.abs(alongPort - prevPort),
        `${label} ${e.id} shares target port on ${key}`
      ).toBeGreaterThanOrEqual(3);
    }
    seen.push(alongPort);
    targetPortsByBoxSide.set(key, seen);

    // First non-zero segment leaves outward from ports.source.
    const firstNonZero = pts.find(
      (p, idx) => idx > 0 && Math.hypot(p.x - pts[0]!.x, p.y - pts[0]!.y) > 1e-6
    )!;
    const outS = outwardDir(route.ports.source);
    expect(signEps(firstNonZero.x - pts[0]!.x), `${label} ${e.id} outS.x`).toBe(outS.x);
    expect(signEps(firstNonZero.y - pts[0]!.y), `${label} ${e.id} outS.y`).toBe(outS.y);

    // Last non-zero segment enters inward from ports.target.
    const last = pts.at(-1)!;
    const beforeLast = [...pts]
      .reverse()
      .find((p) => Math.hypot(p.x - last.x, p.y - last.y) > 1e-6)!;
    const outT = outwardDir(expectedTargetSide);
    expect(signEps(beforeLast.x - last.x), `${label} ${e.id} inT.x`).toBe(outT.x);
    expect(signEps(beforeLast.y - last.y), `${label} ${e.id} inT.y`).toBe(outT.y);
  }

  // 4. Differently-patterned edges (dashed alias vs solid tree edge) never share a lane.
  for (const a of aliasEdges) {
    for (const s of solidEdges) {
      expect(
        collinearOverlap(a.pts, s.pts),
        `${label} ${a.id} shares lane with ${s.id}`
      ).toBeLessThanOrEqual(1e-4);
    }
  }
  assertSvgEdgesDistinctFromAliases(r.svg, label);
}

describe('YAML alias edge ports, facing, back edges, cycles, and box avoidance in all 4 directions (#1632)', () => {
  const TOPOLOGIES: readonly [string, string][] = [
    ['forward sibling alias', ['first: &f', '  x: 1', 'second:', '  ref: *f'].join('\n')],
    [
      'cross-rank shallow to deep',
      ['deep:', '  mid:', '    leaf: &t', '      v: 1', 'shallow:', '  ref: *t'].join('\n'),
    ],
    [
      'same-parent duplicate link',
      ['services:', '  db: &db', '    image: postgres', '  replica: *db'].join('\n'),
    ],
    ['3-level ancestor cycle', ['a: &a', '  b:', '    c:', '      back: *a'].join('\n')],
    ['untitled root back-edge', ['&root', 'a:', '  b:', '    home: *root'].join('\n')],
    ['self-cycle inside nested node', ['node: &self', '  label: head', '  next: *self'].join('\n')],
    ['root self-cycle', ['&root', 'a: 1', 'self: *root'].join('\n')],
    [
      'multi-alias fan-out and mixed targets',
      [
        'a: &a',
        '  v: 1',
        '  b: &b',
        '    c:',
        '      toB: *b',
        '      toA: *a',
        '      leaf:',
        '        k: 1',
      ].join('\n'),
    ],
    ['fan-out array cycle', ['items: &list', '  - a: 1', '  - ref: *list'].join('\n')],
    [
      'large middle box in cycle',
      [
        'a: &a',
        '  k: 1',
        '  b:',
        '    wide: "a very long value stretching the middle box significantly"',
        '    extra: "another row"',
        '    c:',
        '      ref: *a',
      ].join('\n'),
    ],
    [
      'parallel back-edges and self-cycle from one box',
      ['&root', 'a: &a', '  b: &b', '    toRoot: *root', '    toA: *a', '    toSelf: *b'].join(
        '\n'
      ),
    ],
    [
      'dense 7 parallel back-edges targeting one ancestor box',
      [
        'a: &a',
        '  b:',
        '    r1: *a',
        '    r2: *a',
        '    r3: *a',
        '    r4: *a',
        '    r5: *a',
        '    r6: *a',
        '    r7: *a',
      ].join('\n'),
    ],
  ];

  const cases = TOPOLOGIES.flatMap(([name, body]) => ALL_DIRS.map((dir) => ({ name, body, dir })));

  it.each(cases)(
    '$name in $dir never routes through boxes and connects exact ports',
    async ({ name, body, dir }) => {
      const parsed = parseYamlDiagram(`yaml\n${body}\n`);
      expect(parsed.diagnostics).toEqual([]);
      const model: JsonModel = { ...parsed.model, direction: dir };
      const r = await renderJsonForTest(model, LITERAL);
      verifyAllRoutesAndPorts(r, dir, `${name} (${dir})`);
      assertInert(r.svg);
    }
  );

  it('keeps zero lane overlaps between dashed alias edges and solid edges on e2e alias fixtures across all 4 directions (#1626)', async () => {
    const targets = [
      '../../../../e2e/diagrams/yaml/pr-check/aliases.mmd',
      '../../../../e2e/diagrams/yaml/nightly-check/alias-cycle-fold.mmd',
    ];
    for (const rel of targets) {
      const src = YAML_E2E_SOURCES[rel];
      expect(src, rel).toBeDefined();
      const parsed = parseYamlDiagram(src!);
      expect(parsed.diagnostics, rel).toEqual([]);
      for (const dir of ALL_DIRS) {
        const r = await renderJsonForTest({ ...parsed.model, direction: dir }, LITERAL);
        verifyAllRoutesAndPorts(r, dir, `${rel} (${dir})`);
        assertInert(r.svg);
      }
    }
  });

  it('places port dots on the facing side of their box in SVG across LR/RL/TB/BT', async () => {
    const body = ['a: &a', '  b:', '    back: *a'].join('\n');
    const parsed = parseYamlDiagram(`yaml\n${body}\n`);
    for (const dir of ALL_DIRS) {
      const r = await renderJsonForTest({ ...parsed.model, direction: dir }, LITERAL);
      const cBox = r.layout.json!.boxes.find((b) => b.id === 'a.b')!;
      const row = cBox.rows[0]!;
      const edge = r.layout.edges.get(aliasEdgeId(row.row.ast, 'a'))!;
      const portMatch = /<circle class="json-port" cx="([^"]*)"/.exec(rowMarkup(r.svg, 'a.b.back'));
      expect(portMatch, dir).not.toBeNull();
      expect(Number(portMatch![1])).toBeCloseTo(edge.ports.source === 'left' ? 0 : cBox.width, 1);
      // In LR back-edge, a is left of a.b so facing is left; in RL, a is right so facing is right.
      if (dir === 'LR') expect(edge.ports.source).toBe('left');
      if (dir === 'RL') expect(edge.ports.source).toBe('right');
    }
  });
});
