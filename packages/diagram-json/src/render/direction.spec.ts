import type { Dir } from '@mermaid-js/core/layout';
import { describe, expect, it } from 'vitest';
import { renderJsonForTest, type RenderedJson } from './harness.ts';

/**
 * The `direction` statement (#1524, D794, D798): `LR` (the default), `RL`, `TB` and `BT`, as in
 * flowchart. Through the package's render harness, which runs the pipeline and also returns
 * the model and the layout.
 */
const BODY = [
  '{',
  '  "name": "Apple",',
  '  "details": { "type": "Pome", "season": "Fall" },',
  '  "nutrients": { "calories": 52, "vitamins": { "c": "4.6mg" } },',
  '  "origin": { "country": "Kazakhstan" }',
  '}',
].join('\n');

const source = (direction: Dir | undefined, after = false): string =>
  direction === undefined
    ? `json\n${BODY}\n`
    : after
      ? `json\n${BODY}\ndirection ${direction}\n`
      : `json\ndirection ${direction}\n${BODY}\n`;

const DIRS: readonly Dir[] = ['LR', 'RL', 'TB', 'BT'];

/** Each edge's ends: its route's first and last points, the boxes, and the row it leaves. */
function ends(r: RenderedJson) {
  const { layout } = r;
  const views = new Map(layout.json!.boxes.map((b) => [b.id, b]));
  return layout.json!.graph.edges.map((e) => {
    const route = layout.edges.get(e.id)!;
    const parent = layout.nodes.get(e.source)!;
    const child = layout.nodes.get(e.target)!;
    const row = views.get(e.source)!.rows.find((v) => v.row.children?.includes(e.target))!;
    return {
      route,
      parent,
      child,
      rowY: parent.y - parent.height / 2 + row.y + row.height / 2,
      header: views.get(e.target)!.headerHeight,
      start: route.points[0]!,
      end: route.points.at(-1)!,
    };
  });
}

/** Whether segments `a→b` and `c→d` cross or touch, sharing no end. */
function crosses(
  a: { x: number; y: number },
  b: { x: number; y: number },
  c: { x: number; y: number },
  d: { x: number; y: number }
): boolean {
  const o = (p: typeof a, q: typeof a, s: typeof a) =>
    Math.sign((q.x - p.x) * (s.y - p.y) - (q.y - p.y) * (s.x - p.x));
  return o(a, b, c) * o(a, b, d) < 0 && o(c, d, a) * o(c, d, b) < 0;
}

describe('the direction statement (#1524)', () => {
  it('lays out LR without one', async () => {
    const r = await renderJsonForTest(source(undefined));
    expect(r.model.direction).toBe('LR');
    expect(r.layout.json!.graph.direction).toBe('LR');
  });

  it.each(DIRS)('takes %s before or after the document', async (dir) => {
    for (const after of [false, true]) {
      const r = await renderJsonForTest(source(dir, after));
      expect(r.warnings).toEqual([]);
      expect(r.model.direction).toBe(dir);
      expect(r.layout.json!.graph.direction).toBe(dir);
    }
  });

  it('takes the last of several', async () => {
    const r = await renderJsonForTest(`json\ndirection TB\n${BODY}\ndirection RL\n`);
    expect(r.model.direction).toBe('RL');
  });

  it('puts every port on the left in RL, with the children to the left', async () => {
    const r = await renderJsonForTest(source('RL'));
    const all = ends(r);
    expect(all).toHaveLength(4);
    for (const { route, parent, child, rowY, header, start, end } of all) {
      expect(route.ports).toEqual({ source: 'left', target: 'right' });
      expect(child.x + child.width / 2).toBeLessThan(parent.x - parent.width / 2);
      expect(start.x).toBeCloseTo(parent.x - parent.width / 2, 6);
      expect(start.y).toBeCloseTo(rowY, 6);
      expect(end.x).toBeCloseTo(child.x + child.width / 2, 6);
      expect(end.y).toBeCloseTo(child.y - child.height / 2 + header / 2, 6);
    }
    // The port dots are drawn on the left side of their boxes.
    expect([...r.svg.matchAll(/<circle class="json-port" cx="([^"]*)"/g)].map((m) => m[1])).toEqual(
      ['0', '0', '0', '0']
    );
  });

  it.each([
    ['TB', 'top'],
    ['BT', 'bottom'],
  ] as const)(
    'in %s, ports face their child and children are entered from the %s',
    async (dir, side) => {
      const r = await renderJsonForTest(source(dir));
      const all = ends(r);
      expect(all).toHaveLength(4);
      for (const { route, parent, child, rowY, start, end } of all) {
        expect(route.ports.target).toBe(side);
        // The source leaves its row on the side that faces the child's centre.
        const facing = child.x >= parent.x ? 'right' : 'left';
        const sibling = all.filter((e) => e.parent === parent);
        const one = new Set(sibling.map((e) => e.child)).size === 1;
        expect(route.ports.source).toBe(one ? 'right' : facing);
        const sx = parent.x + ((route.ports.source === 'right' ? 1 : -1) * parent.width) / 2;
        expect(start.x).toBeCloseTo(sx, 6);
        expect(start.y).toBeCloseTo(rowY, 6);
        // The middle of the child's top (TB) or bottom (BT).
        const cy = child.y + ((side === 'top' ? -1 : 1) * child.height) / 2;
        expect(end.x).toBeCloseTo(child.x, 6);
        expect(end.y).toBeCloseTo(cy, 6);
        // The child lies past the parent in the flow.
        if (dir === 'TB') expect(child.y).toBeGreaterThan(parent.y);
        else expect(child.y).toBeLessThan(parent.y);
      }
    }
  );

  it.each(DIRS)('draws no two edges crossing in %s', async (dir) => {
    const routes = ends(await renderJsonForTest(source(dir))).map((e) => e.route.points);
    for (const [i, a] of routes.entries()) {
      for (const b of routes.slice(i + 1)) {
        for (let p = 0; p + 1 < a.length; p++) {
          for (let q = 0; q + 1 < b.length; q++) {
            expect(crosses(a[p]!, a[p + 1]!, b[q]!, b[q + 1]!)).toBe(false);
          }
        }
      }
    }
  });
});
