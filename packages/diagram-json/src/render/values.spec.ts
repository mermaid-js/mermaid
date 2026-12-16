import { assertInert } from '@mermaid-js/core/svg';
import { describe, expect, it } from 'vitest';
import { parseJson } from '../parser/parser.ts';
import { renderJsonForTest } from './harness.ts';

/** Long values, colour swatches and duplicate keys (#1526, D793). */
const LONG = 'the quick brown fox jumps over the lazy dog and keeps running far away';
const doc = (body: string): string => `json\n${body}`;
const all = (svg: string, re: RegExp): RegExpMatchArray[] => [...svg.matchAll(re)];
/** The literal colours of redux-color, the theme the type was drawn for (D795). */
const LITERAL = { cssVariables: false, config: { theme: 'redux-color' } } as const;

describe('a long value wraps at json.maxValueWidth (#1526)', () => {
  const source = doc(`{ "short": "x", "text": "${LONG}", "after": 1 }`);

  it('breaks the value at spaces and grows its row', async () => {
    const wide = await renderJsonForTest(source, { config: { json: { maxValueWidth: 2000 } } });
    const narrow = await renderJsonForTest(source, { config: { json: { maxValueWidth: 120 } } });
    const rows = (r: typeof wide) => r.layout.json!.boxes[0]!.rows;
    expect(rows(wide)[1]!.value.lines).toHaveLength(1);
    const lines = rows(narrow)[1]!.value.lines;
    expect(lines.length).toBeGreaterThan(1);
    expect(lines.map((l) => l[0]!.text).join(' ')).toBe(LONG);
    expect(rows(narrow)[1]!.value.width).toBeLessThanOrEqual(120);
    expect(rows(narrow)[1]!.height).toBeGreaterThan(rows(narrow)[0]!.height);
    expect(rows(narrow)[2]!.height).toBe(rows(narrow)[0]!.height);
    expect(all(narrow.svg, /<tspan/g).length).toBeGreaterThan(1);
    assertInert(narrow.svg);
  });

  it('defaults to 300 px', async () => {
    const long = LONG + LONG + LONG;
    const { layout } = await renderJsonForTest(doc(`{ "t": "${long}" }`));
    const { value } = layout.json!.boxes[0]!.rows[0]!;
    expect(value.lines.length).toBeGreaterThan(1);
    expect(value.width).toBeLessThanOrEqual(300);
  });

  it('breaks a word that is wider than the limit', async () => {
    const { layout } = await renderJsonForTest(doc(`{ "t": "${'x'.repeat(200)}" }`), {
      config: { json: { maxValueWidth: 100 } },
    });
    const { value } = layout.json!.boxes[0]!.rows[0]!;
    expect(value.lines.length).toBeGreaterThan(1);
    expect(value.lines.map((l) => l[0]!.text).join('')).toBe('x'.repeat(200));
    expect(value.width).toBeLessThanOrEqual(100);
  });

  it('keeps the port of a summary row at its own centre when a neighbour wrapped', async () => {
    const { layout } = await renderJsonForTest(
      doc(`{ "a": { "k": 1 }, "t": "${LONG}", "b": { "k": 2 } }`),
      { config: { json: { maxValueWidth: 100 } } }
    );
    const [root] = layout.json!.boxes;
    const joined = root!.rows.filter((x) => x.row.children !== undefined);
    expect(joined).toHaveLength(2);
    for (const r of joined) {
      const e = layout.edges.get(`edge:${r.row.children![0]}`)!;
      expect(e.points[0]!.y - (layout.nodes.get(root!.id)!.y - root!.height / 2)).toBeCloseTo(
        r.y + r.height / 2,
        3
      );
    }
    expect(root!.rows[1]!.height).toBeGreaterThan(root!.rows[0]!.height);
  });
});

describe('a hex colour gets a swatch (#1526)', () => {
  const swatches = (svg: string): RegExpMatchArray[] =>
    all(svg, /<rect class="json-swatch"[^>]*>/g);

  it('draws one before the text for #rgb and #rrggbb', async () => {
    const { svg, layout } = await renderJsonForTest(
      doc('{ "a": "#f90", "b": "#33AAcc", "c": "red" }'),
      LITERAL
    );
    const found = swatches(svg);
    expect(found).toHaveLength(2);
    expect(found[0]![0]).toContain('fill="#f90"');
    expect(found[1]![0]).toContain('fill="#33AAcc"');
    const [box] = layout.json!.boxes;
    // The text starts after the swatch.
    const x = (s: string) =>
      Number(new RegExp(`<rect class="json-swatch"[^>]* x="([^"]*)"`).exec(s)![1]);
    expect(x(svg)).toBeCloseTo(box!.valueX, 1);
    const textX = Number(/class="json-value json-string"[^>]* x="([^"]*)"/.exec(svg)![1]);
    expect(textX).toBeGreaterThan(box!.valueX);
    assertInert(svg);
  });

  it('draws text only for anything that is not a valid hex colour', async () => {
    const { svg } = await renderJsonForTest(
      doc(
        '{ "a": "#ggg", "b": "#12", "c": "#12345", "d": "#1234567", "e": "x #fff", "f": "#fff;fill:red", "g": 5 }'
      ),
      LITERAL
    );
    expect(swatches(svg)).toHaveLength(0);
  });
});

describe('a repeated key warns and both rows are drawn (#1526)', () => {
  const source = doc('{ "a": 1, "b": 2, "a": 3 }');

  it('gives JSON_DUPLICATE_KEY at the later key, once per repeat', () => {
    const { diagnostics } = parseJson(doc('{ "a": 1, "a": 2, "a": 3 }'));
    expect(diagnostics.map((d) => `${d.code}/${d.severity}`)).toEqual([
      'JSON_DUPLICATE_KEY/warning',
      'JSON_DUPLICATE_KEY/warning',
    ]);
    expect(diagnostics[0]!.message).toContain('"a"');
  });

  it('keeps every row in source order', async () => {
    const { svg, model, layout } = await renderJsonForTest(source);
    expect(layout.json!.boxes[0]!.rows.map((r) => r.row.ast)).toEqual(['a', 'b', 'a@2']);
    expect(all(svg, /<g class="json-row"/g)).toHaveLength(3);
    expect(model.warnings.map((d) => d.code)).toEqual(['JSON_DUPLICATE_KEY']);
  });
});
