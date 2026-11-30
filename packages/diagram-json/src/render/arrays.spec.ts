import { assertInert } from '@mermaid-js/core/svg';
import { describe, expect, it } from 'vitest';
import type { RenderedJson } from './harness.ts';
import { renderJsonForTest } from './harness.ts';

/**
 * Arrays (#1523, D793): an array of non-empty objects or arrays fans out from its row to one box
 * per item; any other array is a box of index rows. Through the package's render harness, which
 * runs the pipeline and also returns the layout.
 */

const all = (svg: string, re: RegExp): RegExpMatchArray[] => [...svg.matchAll(re)];
const first = (svg: string, re: RegExp): string[] => all(svg, re).map((m) => m[1]!);

const boxIds = (svg: string): string[] => first(svg, /<g class="json-box" data-id="([^"]*)"/g);
const headers = (svg: string): string[] => first(svg, /<text class="json-header"[^>]*>([^<]*)</g);
const edgePairs = ({ layout }: RenderedJson): [string, string][] =>
  layout.json!.graph.edges.map((e) => [e.source, e.target]);

/** Whether a level and an upright segment of two different edges cross. */
function crossings({ layout }: RenderedJson): string[] {
  const segments = [...layout.edges].flatMap(([id, e]) =>
    e.points.slice(1).map((q, i) => ({ id, p: e.points[i]!, q }))
  );
  const EPS = 1e-6;
  const out: string[] = [];
  for (const h of segments.filter((s) => Math.abs(s.p.y - s.q.y) < EPS)) {
    for (const v of segments.filter((s) => s.id !== h.id && Math.abs(s.p.x - s.q.x) < EPS)) {
      const inX = v.p.x > Math.min(h.p.x, h.q.x) + EPS && v.p.x < Math.max(h.p.x, h.q.x) - EPS;
      const inY = h.p.y > Math.min(v.p.y, v.q.y) + EPS && h.p.y < Math.max(v.p.y, v.q.y) - EPS;
      if (inX && inY) out.push(`${h.id} × ${v.id}`);
    }
  }
  return out;
}

const FRUITS = [
  '---',
  'title: Fruits',
  '---',
  'json',
  '{',
  '  "fruits": [',
  '    { "name": "Apple", "details": { "type": "Pome" }, "nutrients": { "calories": 52 } },',
  '    { "name": "Banana", "details": { "type": "Berry" }, "nutrients": { "calories": 89 } },',
  '    { "name": "Orange", "details": { "type": "Citrus" }, "nutrients": { "calories": 47 } }',
  '  ]',
  '}',
].join('\n');

describe('an array of objects fans out from its row (#1523)', () => {
  it('draws one box per item, headed key[i], and no box for the array', async () => {
    const r = await renderJsonForTest(FRUITS);
    expect(boxIds(r.svg)).toEqual([
      '$',
      'fruits[0]',
      'fruits[0].details',
      'fruits[0].nutrients',
      'fruits[1]',
      'fruits[1].details',
      'fruits[1].nutrients',
      'fruits[2]',
      'fruits[2].details',
      'fruits[2].nutrients',
    ]);
    expect(headers(r.svg).slice(0, 5)).toEqual([
      'Fruits',
      'fruits[0]',
      'details',
      'nutrients',
      'fruits[1]',
    ]);
    expect(first(r.svg, /<text class="json-value json-summary"[^>]*>([^<]*)</g)[0]).toBe(
      '[3 items]'
    );
    // The items are one level deeper than the row's box.
    expect(r.layout.json!.boxes.map((b) => b.box.depth)).toEqual([0, 1, 2, 2, 1, 2, 2, 1, 2, 2]);
    expect(r.warnings).toEqual([]);
    assertInert(r.svg);
  });

  it('starts every item’s edge at the one port of the row, in item order, with no crossings', async () => {
    const r = await renderJsonForTest(FRUITS);
    const { layout } = r;
    expect(edgePairs(r).filter(([s]) => s === '$')).toEqual([
      ['$', 'fruits[0]'],
      ['$', 'fruits[1]'],
      ['$', 'fruits[2]'],
    ]);
    const root = layout.nodes.get('$')!;
    const view = layout.json!.boxes[0]!;
    const row = view.rows[0]!;
    for (const i of [0, 1, 2]) {
      const start = layout.edges.get(`edge:fruits[${i}]`)!.points[0]!;
      expect(start.x).toBeCloseTo(root.x + root.width / 2, 6);
      expect(start.y).toBeCloseTo(root.y - root.height / 2 + row.y + row.height / 2, 6);
    }
    const y = (id: string): number => layout.nodes.get(id)!.y;
    expect(y('fruits[0]')).toBeLessThan(y('fruits[1]'));
    expect(y('fruits[1]')).toBeLessThan(y('fruits[2]'));
    expect(crossings(r)).toEqual([]);
    // One dot on the row, however many edges leave it.
    expect(all(r.svg, /<circle class="json-port"/g)).toHaveLength(1 + 3 * 2);
  });

  it('fans out an array of arrays, and headers items of an array in an array index[i]', async () => {
    const r = await renderJsonForTest('json\n{ "m": [[1, 2], [{ "a": 1 }, { "b": 2 }]] }');
    expect(boxIds(r.svg)).toEqual(['$', 'm[0]', 'm[1]', 'm[1][0]', 'm[1][1]']);
    expect(headers(r.svg)).toEqual(['m[0]', 'm[1]', '1[0]', '1[1]']);
    expect(edgePairs(r)).toEqual([
      ['$', 'm[0]'],
      ['$', 'm[1]'],
      ['m[1]', 'm[1][0]'],
      ['m[1]', 'm[1][1]'],
    ]);
    expect(crossings(r)).toEqual([]);
  });
});

describe('any other array is a box of index rows (#1523)', () => {
  it('draws an array of scalars as one box, headed by its key', async () => {
    const r = await renderJsonForTest('json\n{ "nicknames": ["Johnny", "JS"], "n": 1 }');
    expect(boxIds(r.svg)).toEqual(['$', 'nicknames']);
    expect(headers(r.svg)).toEqual(['nicknames']);
    expect(first(r.svg, /<text class="json-key json-index"[^>]*>([^<]*)</g)).toEqual(['0', '1']);
    expect(edgePairs(r)).toEqual([['$', 'nicknames']]);
  });

  it('draws a mixed array as index rows, a nested item as a summary row with a port', async () => {
    const r = await renderJsonForTest(
      'json\n{ "tags": ["a", { "k": 1 }, [{ "x": 1 }, { "y": 2 }], [] ] }'
    );
    expect(boxIds(r.svg)).toEqual(['$', 'tags', 'tags[1]', 'tags[2][0]', 'tags[2][1]']);
    expect(headers(r.svg)).toEqual(['tags', 'tags[1]', '2[0]', '2[1]']);
    expect(first(r.svg, /<text class="json-value json-[a-z]+"[^>]*>([^<]*)</g).slice(1)).toEqual([
      'a',
      '{1 key}',
      '[2 items]',
      '[ ]',
      '1',
      '1',
      '2',
    ]);
    // The ports: the root's row and tags' rows 1 and 2.
    expect(
      first(r.svg, /<g class="json-row" data-id="([^"]*)"[^>]*>(?:(?!<\/g>).)*<circle/g)
    ).toEqual(['tags', 'tags[1]', 'tags[2]']);
    expect(crossings(r)).toEqual([]);
  });

  it('draws {} and [] inline, with no box, edge or port', async () => {
    const r = await renderJsonForTest('json\n{ "o": {}, "a": [], "in": [[], {}] }');
    expect(boxIds(r.svg)).toEqual(['$', 'in']);
    expect(first(r.svg, /<text class="json-value json-empty"[^>]*>([^<]*)</g)).toEqual([
      '{ }',
      '[ ]',
      '[ ]',
      '{ }',
    ]);
    expect(edgePairs(r)).toEqual([['$', 'in']]);
  });
});

describe('a top-level value (#1523)', () => {
  it('draws a top-level scalar as one row with no key column', async () => {
    const r = await renderJsonForTest('json\n42');
    expect(boxIds(r.svg)).toEqual(['$']);
    expect(all(r.svg, /class="json-key/g)).toHaveLength(0);
  });

  it('draws a top-level array of scalars as one box of index rows', async () => {
    const r = await renderJsonForTest('json\n[1, "two", null]');
    expect(boxIds(r.svg)).toEqual(['$']);
    expect(first(r.svg, /<text class="json-key json-index"[^>]*>([^<]*)</g)).toEqual([
      '0',
      '1',
      '2',
    ]);
    expect(r.layout.edges.size).toBe(0);
  });

  it('draws a top-level array of objects as index rows, each joined to its item headed $[i] (D827)', async () => {
    const r = await renderJsonForTest('json\n[{ "a": 1 }, { "b": 2 }, { "c": 3 }]');
    expect(boxIds(r.svg)).toEqual(['$', '$[0]', '$[1]', '$[2]']);
    expect(headers(r.svg)).toEqual(['$[0]', '$[1]', '$[2]']);
    expect(edgePairs(r)).toEqual([
      ['$', '$[0]'],
      ['$', '$[1]'],
      ['$', '$[2]'],
    ]);
    // The root keeps its box: index rows, each a summary row with a port, and no header.
    expect(r.layout.json!.boxes[0]!.box.header).toBeUndefined();
    expect(
      r.layout.json!.boxes[0]!.rows.map(({ row }) => [row.key, row.text, row.children])
    ).toEqual([
      ['0', '{1 key}', ['$[0]']],
      ['1', '{1 key}', ['$[1]']],
      ['2', '{1 key}', ['$[2]']],
    ]);
    expect(crossings(r)).toEqual([]);
    expect(r.warnings).toEqual([]);
  });

  it('heads the root array’s box with the front-matter title (D827)', async () => {
    const r = await renderJsonForTest('---\ntitle: Items\n---\njson\n[{ "a": 1 }, [{ "b": 2 }]]');
    // Item 1, an array of objects, fans out from its row like any other.
    expect(boxIds(r.svg)).toEqual(['$', '$[0]', '$[1][0]']);
    expect(headers(r.svg)).toEqual(['Items', '$[0]', '1[0]']);
  });
});

describe('an index is drawn in the summary colour (#1523, D795)', () => {
  const indexFills = (svg: string): string[] =>
    first(svg, /<text class="json-key json-index"[^>]*fill="([^"]*)"/g);

  it('fills every index with jsonSummaryColor, also in an array with no summary row', async () => {
    const { svg } = await renderJsonForTest('json\n[1, 2]', { cssVariables: false });
    // redux-color's summary colour, as on the design canvas; keys are #4b48c9.
    expect(indexFills(svg)).toEqual(['#5c5a72', '#5c5a72']);
    const mixed = await renderJsonForTest('json\n{ "k": 1, "a": ["x", [1]] }', {
      cssVariables: false,
    });
    // Rows 0 and 1 of `a`, and row 0 of `a[1]`.
    expect(indexFills(mixed.svg)).toEqual(['#5c5a72', '#5c5a72', '#5c5a72']);
    expect(first(mixed.svg, /<text class="json-key"[^>]*fill="([^"]*)"/g)).toEqual([
      '#4b48c9',
      '#4b48c9',
    ]);
  });

  it('declares the summary colour in the root style when only indexes use it', async () => {
    const { svg } = await renderJsonForTest('json\n[1, 2]');
    const [fill] = indexFills(svg);
    const alias = /var\((--[^),]+)/.exec(fill!)?.[1];
    expect(alias).toBeDefined();
    // The alias is declared in the root style, as jsonSummaryColor.
    expect(svg).toMatch(
      new RegExp(`<svg[^>]*style="[^"]*${alias}:var\\(--mermaid-jsonSummaryColor,`)
    );
  });
});
