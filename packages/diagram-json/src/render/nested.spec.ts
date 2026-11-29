import { assertInert } from '@mermaid-js/core/svg';
import { describe, expect, it } from 'vitest';
import { renderJsonForTest } from './harness.ts';

/**
 * Nested objects (#1522, D793, D795): each is a summary row in its parent and a box of its own,
 * joined by an edge from the row's port. Through the package's render harness, which runs the
 * pipeline and also returns the layout.
 */
const NESTED = [
  'json',
  '{',
  '  "name": "Apple",',
  '  "details": { "type": "Pome", "season": "Fall" },',
  '  "nutrients": { "calories": 52, "vitamins": { "c": "4.6mg" } }',
  '}',
].join('\n');

/** The literal colours of redux-color, the default theme (D795). */
const LITERAL = { cssVariables: false };

const all = (svg: string, re: RegExp): RegExpMatchArray[] => [...svg.matchAll(re)];
const first = (svg: string, re: RegExp): string[] => all(svg, re).map((m) => m[1]!);

describe('a nested object is a summary row and a box of its own (#1522)', () => {
  it('draws a box per object, headed by its key, at any depth', async () => {
    const { svg, layout, warnings } = await renderJsonForTest(NESTED);
    expect(first(svg, /<g class="json-box" data-id="([^"]*)"/g)).toEqual([
      '$',
      'details',
      'nutrients',
      'nutrients.vitamins',
    ]);
    expect(first(svg, /<text class="json-header"[^>]*>([^<]*)</g)).toEqual([
      'details',
      'nutrients',
      'vitamins',
    ]);
    expect(first(svg, /<text class="json-value json-summary"[^>]*>([^<]*)</g)).toEqual([
      '{2 keys}',
      '{2 keys}',
      '{1 key}',
    ]);
    expect(layout.json!.boxes.map((b) => b.box.depth)).toEqual([0, 1, 1, 2]);
    expect(layout.nodes.size).toBe(4);
    expect(warnings).toEqual([]);
    assertInert(svg);
  });

  it('starts each edge at its row on the right of the parent and ends it at the child’s header', async () => {
    const { layout } = await renderJsonForTest(NESTED);
    const views = new Map(layout.json!.boxes.map((b) => [b.id, b]));
    const edges = layout.json!.graph.edges;
    expect(edges.map((e) => [e.source, e.target])).toEqual([
      ['$', 'details'],
      ['$', 'nutrients'],
      ['nutrients', 'nutrients.vitamins'],
    ]);
    for (const e of edges) {
      const route = layout.edges.get(e.id)!;
      const parent = layout.nodes.get(e.source)!;
      const child = layout.nodes.get(e.target)!;
      const row = views.get(e.source)!.rows.find((r) => r.row.child === e.target)!;
      const start = route.points[0]!;
      const end = route.points.at(-1)!;
      expect(route.ports).toEqual({ source: 'right', target: 'left' });
      // The row's vertical centre, on the parent's right side.
      expect(start.x).toBeCloseTo(parent.x + parent.width / 2, 6);
      expect(start.y).toBeCloseTo(parent.y - parent.height / 2 + row.y + row.height / 2, 6);
      // The middle of the child's header, on its left side.
      const header = views.get(e.target)!.headerHeight;
      expect(header).toBeGreaterThan(0);
      expect(end.x).toBeCloseTo(child.x - child.width / 2, 6);
      expect(end.y).toBeCloseTo(child.y - child.height / 2 + header / 2, 6);
      // Orthogonal: every segment is level or upright.
      for (const [i, p] of route.points.entries()) {
        const q = route.points[i + 1];
        if (q) expect(Math.min(Math.abs(p.x - q.x), Math.abs(p.y - q.y))).toBeCloseTo(0, 6);
      }
    }
  });

  it('stacks the children in the order of their rows, so no edges cross', async () => {
    const { layout } = await renderJsonForTest(
      'json\n{ "a": { "x": 1 }, "s": 1, "b": { "p": { "q": 1 }, "r": { "t": 2 } }, "c": { "y": 3 } }'
    );
    const y = (id: string): number => layout.nodes.get(id)!.y;
    expect(y('a')).toBeLessThan(y('b'));
    expect(y('b')).toBeLessThan(y('c'));
    expect(y('b.p')).toBeLessThan(y('b.r'));
    // Level and upright segments of two edges never cross.
    const segments = [...layout.edges].flatMap(([id, e]) =>
      e.points.slice(1).map((q, i) => ({ id, p: e.points[i]!, q }))
    );
    const EPS = 1e-6;
    for (const h of segments.filter((s) => Math.abs(s.p.y - s.q.y) < EPS)) {
      for (const v of segments.filter((s) => s.id !== h.id && Math.abs(s.p.x - s.q.x) < EPS)) {
        const inX = v.p.x > Math.min(h.p.x, h.q.x) + EPS && v.p.x < Math.max(h.p.x, h.q.x) - EPS;
        const inY = h.p.y > Math.min(v.p.y, v.q.y) + EPS && h.p.y < Math.max(v.p.y, v.q.y) - EPS;
        expect(inX && inY, `${h.id} crosses ${v.id}`).toBe(false);
      }
    }
  });

  it('draws each edge as a 1.5 px line in jsonEdgeColor with no arrowhead', async () => {
    const { svg } = await renderJsonForTest(NESTED, LITERAL);
    const edges = all(svg, /<path class="json-edge"[^>]*>/g).map((m) => m[0]);
    expect(edges).toHaveLength(3);
    for (const e of edges) {
      expect(e).toContain('stroke="#000000"');
      expect(e).toContain('stroke-width="1.5"');
      expect(e).toContain('fill="none"');
      expect(e).not.toContain('marker');
    }
    expect(svg).not.toContain('<marker');
    const custom = await renderJsonForTest(NESTED, {
      ...LITERAL,
      config: { themeVariables: { jsonEdgeColor: '#123456' } },
    });
    expect(custom.svg).toMatch(/<path class="json-edge"[^>]*stroke="#123456"/);
  });

  it('draws every edge with level and upright legs only, from its port to the header', async () => {
    const { svg, layout } = await renderJsonForTest(
      'json\n{ "a": { "n": 1, "c": "x", "d": { "t": 1, "s": 2 }, "u": { "c": 5, "f": 2, "v": 4 } }, "b": { "d": { "t": 1 } } }'
    );
    const drawn = first(svg, /<path class="json-edge" d="([^"]*)"/g);
    expect(drawn).toHaveLength(5);
    // An edge is drawn for each box but the root, in the order of the boxes.
    const routes = layout.json!.boxes.slice(1).map((b) => layout.edges.get(`edge:${b.id}`)!);
    for (const [i, d] of drawn.entries()) {
      // Only `M` and `L`: straight legs, no arcs or curves.
      expect(d.startsWith('M')).toBe(true);
      const pieces = d.slice(1).split('L');
      expect(pieces.length).toBeGreaterThan(1);
      for (const piece of pieces) expect(piece).toMatch(/^[-\d.]+,[-\d.]+$/);
      const points = pieces.map((p) => p.split(',').map(Number));
      for (const [k, [x, y]] of points.entries()) {
        const next = points[k + 1];
        if (next) expect(x === next[0] || y === next[1], d).toBe(true);
      }
      // The line drawn starts and ends where the layout's route does.
      const route = routes[i]!.points;
      expect(points[0]![0]).toBeCloseTo(route[0]!.x, 1);
      expect(points[0]![1]).toBeCloseTo(route[0]!.y, 1);
      expect(points.at(-1)![0]).toBeCloseTo(route.at(-1)!.x, 1);
      expect(points.at(-1)![1]).toBeCloseTo(route.at(-1)!.y, 1);
    }
  });

  it('draws a port dot on each row with a box of its own, white and ringed in its box’s border colour', async () => {
    const { svg, layout } = await renderJsonForTest(NESTED, LITERAL);
    const ports = all(
      svg,
      /<g class="json-row" data-id="([^"]*)"[^>]*>(?:(?!<\/g>).)*<circle class="json-port" cx="([^"]*)" cy="([^"]*)" r="4" fill="#ffffff" stroke="([^"]*)" stroke-width="2"/g
    );
    // The root's two ports take the root's border, the one on `nutrients` its own box's.
    expect(ports.map((m) => [m[1], m[4]])).toEqual([
      ['details', '#e879f9'],
      ['nutrients', '#e879f9'],
      ['nutrients.vitamins', '#2dd4bf'],
    ]);
    expect(all(svg, /<circle class="json-port"/g)).toHaveLength(3);
    // The dot sits on the box's right side, at its row's middle: where the edge starts.
    const [root] = layout.json!.boxes;
    const row = root!.rows[1]!;
    // The writer rounds what it draws.
    expect(Number(ports[0]![2])).toBeCloseTo(root!.width, 2);
    expect(Number(ports[0]![3])).toBeCloseTo(row.y + row.height / 2, 2);
  });
});

/** `[border, header fill]` of every box, in document order. */
const boxColors = (svg: string): [string, string | undefined][] =>
  all(
    svg,
    /<rect class="json-box-outline"[^>]*stroke="([^"]*)"[^>]*>(?:<path class="json-header-bkg"[^>]*fill="([^"]*)")?/g
  ).map((m) => [m[1]!, m[2]]);

/** A chain of objects `depth` deep. */
const chain = (depth: number): string =>
  `json\n${'{ "k": '.repeat(depth)}{ "v": 1 }${' }'.repeat(depth)}`;

describe('a box’s border and header go by its depth (#1522, D795)', () => {
  it('is fuchsia, teal and orange at depths 0, 1 and 2 under redux-color', async () => {
    const { svg } = await renderJsonForTest(`---\ntitle: T\n---\n${chain(2)}`, LITERAL);
    expect(boxColors(svg)).toEqual([
      ['#e879f9', '#fdf4ff'],
      ['#2dd4bf', '#f0fdfa'],
      ['#fb923c', '#fff7ed'],
    ]);
    // The rule under each header is its box's border colour.
    expect(first(svg, /<path class="json-header-rule"[^>]*stroke="([^"]*)"/g)).toEqual([
      '#e879f9',
      '#2dd4bf',
      '#fb923c',
    ]);
  });

  it('repeats after the last slot of the palette', async () => {
    const { svg } = await renderJsonForTest(chain(13), LITERAL);
    const colors = boxColors(svg);
    expect(colors).toHaveLength(14);
    expect(new Set(colors.slice(0, 12).map(([b]) => b)).size).toBe(12);
    expect(colors[0]).toEqual(['#e879f9', undefined]);
    expect(colors[12]).toEqual(['#e879f9', '#fdf4ff']);
    expect(colors[13]).toEqual(colors[1]);
  });

  it('repeats after the last colour of an author’s shorter palette', async () => {
    const { svg } = await renderJsonForTest(chain(3), {
      ...LITERAL,
      config: {
        themeVariables: {
          borderColorArray: ['#111111', '#222222'],
          bkgColorArray: ['#eeeeee', '#dddddd', '#cccccc'],
        },
      },
    });
    expect(boxColors(svg)).toEqual([
      ['#111111', undefined],
      ['#222222', '#dddddd'],
      ['#111111', '#cccccc'],
      ['#222222', '#eeeeee'],
    ]);
  });

  it('is monochrome under redux, whose palettes are empty', async () => {
    const { svg } = await renderJsonForTest(chain(2), { ...LITERAL, config: { theme: 'redux' } });
    const colors = boxColors(svg);
    expect(colors).toHaveLength(3);
    expect(new Set(colors.map(([b]) => b))).toEqual(new Set(['#28253d']));
    expect(new Set(colors.slice(1).map(([, h]) => h))).toEqual(new Set(['#f9f9fb']));
    expect(new Set(first(svg, /<circle class="json-port"[^>]*stroke="([^"]*)"/g))).toEqual(
      new Set(['#28253d'])
    );
  });

  it('follows an author’s jsonBorder<n> and jsonHeaderBkg<n>', async () => {
    const { svg } = await renderJsonForTest(chain(1), {
      ...LITERAL,
      config: { themeVariables: { jsonBorder1: '#123456', jsonHeaderBkg1: '#abcdef' } },
    });
    expect(boxColors(svg)).toEqual([
      ['#e879f9', undefined],
      ['#123456', '#abcdef'],
    ]);
  });
});

describe('what has no box of its own yet (#1523)', () => {
  it('keeps a nested array, and an object in an array, as a summary with no port', async () => {
    const { svg, layout } = await renderJsonForTest(
      'json\n{ "list": [1, 2], "items": [{ "a": 1 }], "empty": {}, "o": { "in": [{ "b": 2 }] } }'
    );
    expect(first(svg, /<g class="json-box" data-id="([^"]*)"/g)).toEqual(['$', 'o']);
    expect(all(svg, /<circle class="json-port"/g)).toHaveLength(1);
    expect(layout.edges.size).toBe(1);
  });
});
