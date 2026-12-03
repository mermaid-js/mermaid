import { assertInert } from '@mermaid-js/core/svg';
import { describe, expect, it } from 'vitest';
import { renderJsonForTest } from './harness.ts';

const LITERAL = { cssVariables: false };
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
