import { describe, expect, it } from 'vitest';
import { renderJsonForTest } from './harness.ts';

/**
 * Folding (#1527, D796): `path@{ view: collapsed }` and `json.collapseDepth` fold boxes. A folded
 * box and everything under it are neither laid out nor drawn; the row that led to it keeps its
 * summary and shows the collapsed marker (three dots in `jsonCollapsedColor`) instead of the port
 * dot. Through the package's render harness, with literal colours.
 */
const BODY = [
  '{',
  '  "fruits": [',
  '    { "name": "Apple", "details": { "type": "Pome" }, "nutrients": { "fiber": "2.4g" } },',
  '    { "name": "Banana", "details": { "type": "Berry" } }',
  '  ],',
  '  "address": { "city": "New York", "geo": { "lat": 40.7 } }',
  '}',
].join('\n');

const render = (statements: string, config: Record<string, unknown> = {}) =>
  renderJsonForTest(`json\n${statements}\n${BODY}\n`, { cssVariables: false, config });

const ALL = [
  '$',
  'fruits[0]',
  'fruits[0].details',
  'fruits[0].nutrients',
  'fruits[1]',
  'fruits[1].details',
  'address',
  'address.geo',
];

/** The markup of the row `id`: from its group to the next row's or box's. */
function row(svg: string, id: string): string {
  const start = svg.indexOf(`<g class="json-row" data-id="${id}"`);
  expect(start, id).toBeGreaterThanOrEqual(0);
  const rest = svg.slice(start + 1);
  const next = rest.search(/<g class="json-(?:row|box)" /);
  return svg.slice(start, next < 0 ? undefined : start + 1 + next);
}

const dots = (markup: string) => [...markup.matchAll(/<circle class="json-collapsed-dot"[^>]*>/g)];
const ports = (markup: string) => (markup.match(/class="json-port"/g) ?? []).length;
const boxIds = (svg: string) =>
  [...svg.matchAll(/<g class="json-box" data-id="([^"]*)"/g)].map((m) => m[1]);

describe('path@{ view: collapsed } (#1527)', () => {
  it('draws everything when nothing is folded', async () => {
    const { svg, layout, warnings } = await render('');
    expect(warnings).toEqual([]);
    expect([...layout.nodes.keys()].sort()).toEqual([...ALL].sort());
    expect(svg).not.toContain('json-collapsed');
    expect(boxIds(svg)).toEqual(ALL);
  });

  it('leaves the folded box and its edge out of the layout and the SVG', async () => {
    const { svg, layout, warnings } = await render('fruits[0].nutrients@{ view: collapsed }');
    expect(warnings).toEqual([]);
    expect(layout.nodes.has('fruits[0].nutrients')).toBe(false);
    expect(layout.edges.has('edge:fruits[0].nutrients')).toBe(false);
    expect(boxIds(svg)).toEqual(ALL.filter((id) => id !== 'fruits[0].nutrients'));
    // The other rows of the box keep their ports.
    expect(ports(row(svg, 'fruits[0].details'))).toBe(1);
  });

  it('keeps the summary row, with three dots in jsonCollapsedColor instead of the port', async () => {
    const { svg } = await render('fruits[0].nutrients@{ view: collapsed }');
    const folded = row(svg, 'fruits[0].nutrients');
    expect(folded).toContain('{1 key}');
    expect(ports(folded)).toBe(0);
    const marker = dots(folded);
    expect(marker).toHaveLength(3);
    for (const m of marker) {
      expect(m[0]).toContain('fill="#5c5a72"'); // the summary ink: clusterBorder misses AA on the box (D832)
      expect(m[0]).toContain('r="2"');
    }
    // In a row, left to right, 4 px dots 3 px apart.
    const cx = marker.map((m) => Number(/cx="([^"]*)"/.exec(m[0])![1]));
    expect(cx[1]! - cx[0]!).toBe(7);
    expect(cx[2]! - cx[1]!).toBe(7);
  });

  it('puts the marker inside the box, after the summary, and widens the box for it', async () => {
    const open = await render('');
    const { svg, layout } = await render('fruits[0].nutrients@{ view: collapsed }');
    const box = layout.json!.boxes.find((b) => b.id === 'fruits[0]')!;
    const before = open.layout.json!.boxes.find((b) => b.id === 'fruits[0]')!;
    const r = box.rows.find((x) => x.row.path === 'fruits[0].nutrients')!;
    const cx = dots(row(svg, 'fruits[0].nutrients')).map((m) =>
      Number(/cx="([^"]*)"/.exec(m[0])![1])
    );
    expect(Math.min(...cx) - 2).toBeGreaterThan(box.valueX + r.value.width);
    expect(Math.max(...cx) + 2).toBeLessThan(box.width);
    expect(box.width).toBeGreaterThanOrEqual(before.width);
  });

  it('folds everything under a folded box too (a fan-out item stays as a stub, D834)', async () => {
    const { layout } = await render('fruits[0]@{ view: collapsed }');
    expect(layout.nodes.has('fruits[0]')).toBe(true);
    expect(layout.nodes.has('fruits[0].details')).toBe(false);
    expect(layout.nodes.has('fruits[0].nutrients')).toBe(false);
    expect(layout.nodes.has('fruits[1]')).toBe(true);
  });

  it('a fan-out row keeps its port while one item is still drawn', async () => {
    const { svg } = await render('fruits[0]@{ view: collapsed }');
    const fruits = row(svg, 'fruits');
    expect(ports(fruits)).toBe(1);
    expect(dots(fruits)).toHaveLength(0);
  });

  it('folding the fan-out array folds every item, and its row shows the marker', async () => {
    const { svg, layout } = await render('fruits@{ view: collapsed }');
    expect([...layout.nodes.keys()].sort()).toEqual(['$', 'address', 'address.geo']);
    const fruits = row(svg, 'fruits');
    expect(ports(fruits)).toBe(0);
    expect(dots(fruits)).toHaveLength(3);
  });

  it('folding the root warns JSON_FOLD_ROOT and draws as before (D831)', async () => {
    const plain = await render('');
    const root = await render('$@{ view: collapsed }');
    expect(root.model.warnings.map((d) => d.code)).toEqual(['JSON_FOLD_ROOT']);
    expect(root.svg).toBe(plain.svg);
  });

  it('a fold on a scalar is JSON_PATH_UNKNOWN and folds nothing', async () => {
    const plain = await render('');
    const { svg, model } = await render('address.city@{ view: collapsed }');
    expect(model.warnings.map((d) => d.code)).toEqual(['JSON_PATH_UNKNOWN']);
    expect(svg).toBe(plain.svg);
  });
});

describe('json.collapseDepth (#1527)', () => {
  const nodes = async (depth: number | undefined, statements = '') =>
    [
      ...(
        await render(statements, depth === undefined ? {} : { json: { collapseDepth: depth } })
      ).layout.nodes.keys(),
    ].sort();

  it('unset, nothing folds', async () => {
    expect(await nodes(undefined)).toEqual([...ALL].sort());
  });

  it('0 draws only the document, its nested rows folded', async () => {
    expect(await nodes(0)).toEqual(['$']);
    const { svg } = await render('', { json: { collapseDepth: 0 } });
    expect(dots(row(svg, 'fruits'))).toHaveLength(3);
    expect(dots(row(svg, 'address'))).toHaveLength(3);
    expect(ports(svg)).toBe(0);
  });

  it('1 draws the document and its children', async () => {
    expect(await nodes(1)).toEqual(['$', 'address', 'fruits[0]', 'fruits[1]']);
  });

  it('a depth past the deepest box folds nothing', async () => {
    expect(await nodes(5)).toEqual([...ALL].sort());
  });

  it('a fold statement still folds a box above the depth', async () => {
    expect(await nodes(1, 'address@{ view: collapsed }')).toEqual(['$', 'fruits[0]', 'fruits[1]']);
  });
});

describe('path@{ view: expanded } under json.collapseDepth (#1528, D831)', () => {
  const nodes = async (statements: string, depth = 1) =>
    [...(await render(statements, { json: { collapseDepth: depth } })).layout.nodes.keys()].sort();

  it('keeps the subtree open, with everything below it', async () => {
    const plain = await nodes('');
    expect(plain).toEqual(['$', 'address', 'fruits[0]', 'fruits[1]']);
    expect(await nodes('address@{ view: expanded }')).toEqual([...plain, 'address.geo'].sort());
    expect(await nodes('fruits@{ view: expanded }')).toEqual(
      ALL.filter((id) => id !== 'address.geo').sort()
    );
    expect(await nodes('$@{ view: expanded }')).toEqual([...ALL].sort());
  });

  it('overrides nothing else: an explicit fold inside it still folds', async () => {
    const got = await nodes('fruits@{ view: expanded }\nfruits[0].nutrients@{ view: collapsed }');
    expect(got).not.toContain('fruits[0].nutrients');
    expect(got).toContain('fruits[0].details');
  });

  it('the last statement for a value wins', async () => {
    expect(await nodes('address@{ view: collapsed }\naddress@{ view: expanded }')).toContain(
      'address'
    );
    expect(await nodes('address@{ view: expanded }\naddress@{ view: collapsed }')).not.toContain(
      'address'
    );
  });

  it('folds nothing without collapseDepth', async () => {
    const { layout } = await render('address@{ view: expanded }');
    expect([...layout.nodes.keys()].sort()).toEqual([...ALL].sort());
  });
});
