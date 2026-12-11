import { describe, expect, it } from 'vitest';
import type { Dir, LayoutGraph, LayoutModel } from '@mermaid-js/core/layout';
import { validateLayout } from '@mermaid-js/core/layout';
import { tree as coreTreeEngine } from '@mermaid-js/core/layout/tree';
import { tidyTreeEngine } from './engine.ts';
import { tidyTreeExtension } from './index.ts';

const SPACING = { node: 20, rank: 40, edge: 10 };

/** Builds a LayoutGraph from `[id, width, height]` tuples and `source>target` edge specs. */
function makeGraph(
  nodes: readonly (readonly [string, number, number])[],
  edges: readonly string[],
  extra: Partial<LayoutGraph> = {}
): LayoutGraph {
  return {
    direction: 'TB',
    nodes: nodes.map(([id, width, height]) => ({ id, width, height })),
    edges: edges.map((spec, i) => {
      const [source, target] = spec.split('>') as [string, string];
      return { id: `e${i}`, source, target, minLen: 1 };
    }),
    groups: [],
    spacing: SPACING,
    ...extra,
  };
}

const nodeAt = (model: LayoutModel, id: string) => model.nodes.get(id)!;

describe('tidyTreeEngine: input validation and trivial graphs', () => {
  it('rejects duplicate ids, unknown edge endpoints, and non-finite or negative sizes', () => {
    expect(() =>
      tidyTreeEngine(
        makeGraph(
          [
            ['a', 40, 20],
            ['a', 40, 20],
          ],
          []
        )
      )
    ).toThrow(/duplicate node id 'a'/);
    expect(() => tidyTreeEngine(makeGraph([['a', 40, 20]], ['a>missing']))).toThrow(
      /unknown target 'missing'/
    );
    expect(() => tidyTreeEngine(makeGraph([['a', Number.NaN, 20]], []))).toThrow(RangeError);
    expect(() => tidyTreeEngine(makeGraph([['a', 40, -1]], []))).toThrow(RangeError);
    expect(() =>
      tidyTreeEngine(makeGraph([['a', 40, 20]], [], { spacing: { node: -5, rank: 40, edge: 10 } }))
    ).toThrow(RangeError);
    expect(() =>
      tidyTreeEngine(makeGraph([['a', 40, 20]], [], { spacing: { node: 20, rank: 40, edge: -1 } }))
    ).toThrow(RangeError);
    expect(() =>
      tidyTreeEngine(
        makeGraph([['a', 40, 20]], [], { spacing: { node: 20, rank: 40, edge: Number.NaN } })
      )
    ).toThrow(RangeError);
    expect(() =>
      tidyTreeEngine(
        makeGraph([['a', 40, 20]], [], {
          spacing: { node: 20, rank: 40, edge: Number.POSITIVE_INFINITY },
        })
      )
    ).toThrow(RangeError);
    expect(() => tidyTreeEngine(makeGraph([['a', 40, 20]], [], { diagramPadding: -1 }))).toThrow(
      RangeError
    );
    expect(() => tidyTreeEngine(makeGraph([['a', 40, 20]], [], { headRoom: -1 }))).toThrow(
      RangeError
    );
    expect(() => tidyTreeEngine(makeGraph([['a', 40, 20]], [], { headRoom: Number.NaN }))).toThrow(
      RangeError
    );
    const badStartMarker = makeGraph(
      [
        ['a', 40, 20],
        ['b', 40, 20],
      ],
      ['a>b']
    );
    badStartMarker.edges[0]!.startMarker = { length: -2, width: 10 };
    expect(() => tidyTreeEngine(badStartMarker)).toThrow(RangeError);
    const badEndMarker = makeGraph(
      [
        ['a', 40, 20],
        ['b', 40, 20],
      ],
      ['a>b']
    );
    badEndMarker.edges[0]!.endMarker = { length: 12, width: Number.POSITIVE_INFINITY };
    expect(() => tidyTreeEngine(badEndMarker)).toThrow(RangeError);
  });

  it('lays out an empty graph with only diagramPadding', () => {
    const g = makeGraph([], [], { diagramPadding: 12 });
    const m = tidyTreeEngine(g);
    expect(validateLayout(g, m)).toEqual([]);
    expect(m.width).toBe(24);
    expect(m.height).toBe(24);
    expect(m.nodes.size).toBe(0);
    expect(m.edges.size).toBe(0);
    expect(m.direction).toBe('TB');
  });

  it('lays out a single node inside diagramPadding', () => {
    const g = makeGraph([['root', 100, 50]], [], { diagramPadding: 15 });
    const m = tidyTreeEngine(g);
    expect(validateLayout(g, m)).toEqual([]);
    expect(m.width).toBe(130);
    expect(m.height).toBe(80);
    expect(nodeAt(m, 'root')).toEqual({ x: 65, y: 40, width: 100, height: 50 });
  });
});

describe('tidyTreeEngine: basic TB layout and edge routes', () => {
  const g = makeGraph(
    [
      ['r', 80, 40],
      ['a', 60, 30],
      ['b', 100, 30],
    ],
    ['r>a', 'r>b'],
    { direction: 'TB', diagramPadding: 10 }
  );
  const m = tidyTreeEngine(g);

  it('passes validateLayout', () => {
    expect(validateLayout(g, m)).toEqual([]);
  });

  it('separates levels by spacing.rank and siblings by spacing.node', () => {
    const r = nodeAt(m, 'r');
    const a = nodeAt(m, 'a');
    const b = nodeAt(m, 'b');
    // Vertical gap between bottom of r and top of children is spacing.rank (40).
    expect(a.y - a.height / 2 - (r.y + r.height / 2)).toBe(40);
    expect(b.y - b.height / 2 - (r.y + r.height / 2)).toBe(40);
    // Horizontal gap between right of a and left of b is spacing.node (20).
    expect(b.x - b.width / 2 - (a.x + a.width / 2)).toBe(20);
    // Root is centred over the span from a's left border to b's right border.
    const spanMid = (a.x - a.width / 2 + (b.x + b.width / 2)) / 2;
    expect(r.x).toBe(spanMid);
  });

  it('emits 2-point port-to-port edge routes anchored on facing borders', () => {
    const r = nodeAt(m, 'r');
    const a = nodeAt(m, 'a');
    const e0 = m.edges.get('e0')!;
    expect(e0.ports).toEqual({ source: 'bottom', target: 'top' });
    expect(e0.points).toEqual([
      { x: r.x, y: r.y + r.height / 2, axis: 'v' },
      { x: a.x, y: a.y - a.height / 2, axis: 'v' },
    ]);
  });

  it('preserves graph.direction on the model', () => {
    const dir: Dir = m.direction;
    expect(dir).toBe('TB');
  });
});

describe('tidyTreeEngine: all four directions (TB, BT, LR, RL)', () => {
  const dirs: readonly {
    dir: Dir;
    ports: { source: string; target: string };
    axis: 'h' | 'v';
    checkOrder: (m: LayoutModel) => void;
  }[] = [
    {
      dir: 'TB',
      ports: { source: 'bottom', target: 'top' },
      axis: 'v',
      checkOrder: (m) => {
        const [r, a, b, a1] = [nodeAt(m, 'r'), nodeAt(m, 'a'), nodeAt(m, 'b'), nodeAt(m, 'a1')];
        expect(a.y - a.height / 2 - (r.y + r.height / 2)).toBe(40);
        expect(a1.y - a1.height / 2 - (a.y + a.height / 2)).toBe(40);
        expect(b.x - b.width / 2 - (a.x + a.width / 2)).toBe(20);
      },
    },
    {
      dir: 'BT',
      ports: { source: 'top', target: 'bottom' },
      axis: 'v',
      checkOrder: (m) => {
        const [r, a, b, a1] = [nodeAt(m, 'r'), nodeAt(m, 'a'), nodeAt(m, 'b'), nodeAt(m, 'a1')];
        expect(r.y - r.height / 2 - (a.y + a.height / 2)).toBe(40);
        expect(a.y - a.height / 2 - (a1.y + a1.height / 2)).toBe(40);
        expect(b.x - b.width / 2 - (a.x + a.width / 2)).toBe(20);
      },
    },
    {
      dir: 'LR',
      ports: { source: 'right', target: 'left' },
      axis: 'h',
      checkOrder: (m) => {
        const [r, a, b, a1] = [nodeAt(m, 'r'), nodeAt(m, 'a'), nodeAt(m, 'b'), nodeAt(m, 'a1')];
        expect(a.x - a.width / 2 - (r.x + r.width / 2)).toBe(40);
        expect(a1.x - a1.width / 2 - (a.x + a.width / 2)).toBe(40);
        expect(b.y - b.height / 2 - (a.y + a.height / 2)).toBe(20);
      },
    },
    {
      dir: 'RL',
      ports: { source: 'left', target: 'right' },
      axis: 'h',
      checkOrder: (m) => {
        const [r, a, b, a1] = [nodeAt(m, 'r'), nodeAt(m, 'a'), nodeAt(m, 'b'), nodeAt(m, 'a1')];
        expect(r.x - r.width / 2 - (a.x + a.width / 2)).toBe(40);
        expect(a.x - a.width / 2 - (a1.x + a1.width / 2)).toBe(40);
        expect(b.y - b.height / 2 - (a.y + a.height / 2)).toBe(20);
      },
    },
  ];

  it.each(dirs)('lays out $dir with valid geometry, spacing, and facing ports', (c) => {
    const g = makeGraph(
      [
        ['r', 80, 40],
        ['a', 60, 50],
        ['b', 100, 30],
        ['a1', 50, 25],
      ],
      ['r>a', 'r>b', 'a>a1'],
      { direction: c.dir, diagramPadding: 8 }
    );
    const m = tidyTreeEngine(g);
    expect(validateLayout(g, m)).toEqual([]);
    expect(m.direction).toBe(c.dir);
    c.checkOrder(m);
    for (const edge of m.edges.values()) {
      expect(edge.ports).toEqual(c.ports);
      expect(edge.points).toHaveLength(2);
      expect(edge.points[0]!.axis).toBe(c.axis);
      expect(edge.points[1]!.axis).toBe(c.axis);
    }
  });
});

describe('tidyTreeEngine: non-layered van der Ploeg contour packing', () => {
  it('packs an asymmetric tree strictly tighter across the sibling axis than band stacking', () => {
    // Subtree `a` has 3 wide children (total span 3*100 + 2*20 = 340); sibling `b` is a 40px leaf.
    // Rectangular band stacking would require 340 + 20 + 40 = 400px breadth.
    // Contour packing nests `b` beside `a` above `a3`, keeping total breadth at 340px.
    const g = makeGraph(
      [
        ['r', 40, 20],
        ['a', 40, 20],
        ['b', 40, 20],
        ['a1', 100, 20],
        ['a2', 100, 20],
        ['a3', 100, 20],
      ],
      ['r>a', 'r>b', 'a>a1', 'a>a2', 'a>a3'],
      { direction: 'TB', diagramPadding: 0 }
    );
    const m = tidyTreeEngine(g);
    expect(validateLayout(g, m)).toEqual([]);
    expect(m.width).toBe(340);
    expect(m.width).toBeLessThan(400);
    // Exact spacing.node separation between `a` and `b`.
    const a = nodeAt(m, 'a');
    const b = nodeAt(m, 'b');
    expect(b.x - b.width / 2 - (a.x + a.width / 2)).toBe(20);
  });

  it('packs an asymmetric LR tree strictly tighter vertically than band stacking', () => {
    const g = makeGraph(
      [
        ['r', 40, 20],
        ['a', 40, 20],
        ['b', 40, 20],
        ['a1', 40, 80],
        ['a2', 40, 80],
        ['a3', 40, 80],
      ],
      ['r>a', 'r>b', 'a>a1', 'a>a2', 'a>a3'],
      { direction: 'LR', diagramPadding: 0 }
    );
    const m = tidyTreeEngine(g);
    expect(validateLayout(g, m)).toEqual([]);
    // Band height = 3*80 + 2*20 = 280; band stacking would take 280 + 20 + 20 = 320.
    expect(m.height).toBe(280);
    expect(m.height).toBeLessThan(320);
  });

  it('places children directly below variable-height parents without global layer alignment', () => {
    const g = makeGraph(
      [
        ['r', 40, 20],
        ['tall', 40, 100],
        ['short', 40, 20],
        ['underTall', 40, 20],
        ['underShort', 40, 20],
      ],
      ['r>tall', 'r>short', 'tall>underTall', 'short>underShort'],
      { direction: 'TB', diagramPadding: 0 }
    );
    const m = tidyTreeEngine(g);
    expect(validateLayout(g, m)).toEqual([]);
    const tall = nodeAt(m, 'tall');
    const short = nodeAt(m, 'short');
    const underTall = nodeAt(m, 'underTall');
    const underShort = nodeAt(m, 'underShort');
    expect(underTall.y - underTall.height / 2 - (tall.y + tall.height / 2)).toBe(40);
    expect(underShort.y - underShort.height / 2 - (short.y + short.height / 2)).toBe(40);
    expect(underShort.y).toBeLessThan(underTall.y);
  });

  it('resolves deep non-adjacent subtree collisions and evenly spaces intermediate siblings', () => {
    // Classic van der Ploeg case: `a` and `c` have wide grandchildren that collide underneath
    // short middle sibling `b`. `b` must be evenly distributed between `a` and `c`.
    const g = makeGraph(
      [
        ['r', 40, 20],
        ['a', 40, 20],
        ['b', 40, 20],
        ['c', 40, 20],
        ['a1', 40, 20],
        ['a2', 200, 20],
        ['c1', 40, 20],
        ['c2', 200, 20],
      ],
      ['r>a', 'r>b', 'r>c', 'a>a1', 'a1>a2', 'c>c1', 'c1>c2'],
      { direction: 'TB', diagramPadding: 0 }
    );
    const m = tidyTreeEngine(g);
    expect(validateLayout(g, m)).toEqual([]);
    const a2 = nodeAt(m, 'a2');
    const c2 = nodeAt(m, 'c2');
    // Deep grandchildren sit exactly spacing.node (20) apart.
    expect(c2.x - c2.width / 2 - (a2.x + a2.width / 2)).toBe(20);
    // Middle sibling `b` is centred halfway between `a` and `c`.
    const a = nodeAt(m, 'a');
    const b = nodeAt(m, 'b');
    const c = nodeAt(m, 'c');
    expect(b.x).toBe((a.x + c.x) / 2);
  });

  it('handles zero-size nodes, zero spacing, and deep chains without stack overflow', () => {
    const zero = makeGraph(
      [
        ['r', 0, 0],
        ['a', 0, 0],
        ['b', 0, 0],
      ],
      ['r>a', 'r>b'],
      { spacing: { node: 0, rank: 0, edge: 0 }, diagramPadding: 0 }
    );
    expect(validateLayout(zero, tidyTreeEngine(zero))).toEqual([]);

    const depth = 3000;
    const nodes: [string, number, number][] = [];
    const edges: string[] = [];
    for (let i = 0; i < depth; i++) {
      nodes.push([`n${i}`, 40, 20]);
      if (i > 0) edges.push(`n${i - 1}>n${i}`);
    }
    const deep = makeGraph(nodes, edges, { direction: 'TB', diagramPadding: 0 });
    const model = tidyTreeEngine(deep);
    expect(model.nodes.size).toBe(depth);
    expect(nodeAt(model, `n${depth - 1}`).y).toBe((depth - 1) * (20 + 40) + 10);
  });

  it('threads both left and right contours across mixed-depth variable-height subtrees without overlap', () => {
    // Exercises setLeftThread, setRightThread, ContourBound updates, and variable-height overlap:
    // - `a`: tall single node (h=110) with child `a1` (wide)
    // - `b`: short leaf (h=20)
    // - `c`: medium chain `c -> c1 -> c2` (passes beside `a` and `a1`)
    // - `d`: deeper chain `d -> d1 -> d2 -> d3` (threads left contour below `a`, `b`, `c`)
    const g = makeGraph(
      [
        ['r', 60, 20],
        ['a', 50, 110],
        ['a1', 160, 25],
        ['b', 40, 20],
        ['c', 40, 20],
        ['c1', 90, 20],
        ['c2', 120, 30],
        ['d', 40, 20],
        ['d1', 40, 20],
        ['d2', 40, 20],
        ['d3', 180, 25],
      ],
      ['r>a', 'a>a1', 'r>b', 'r>c', 'c>c1', 'c1>c2', 'r>d', 'd>d1', 'd1>d2', 'd2>d3'],
      { direction: 'TB', diagramPadding: 5 }
    );
    const m = tidyTreeEngine(g);
    expect(validateLayout(g, m)).toEqual([]);
  });
});

describe('tidyTreeEngine: two-sided horizontal layout (twoSided: true)', () => {
  it('splits branches with D283 balance, uniform spacing, centred root, and port-to-port edges', () => {
    const g = makeGraph(
      [
        ['r', 80, 40],
        ['a', 40, 20],
        ['b', 40, 20],
        ['c', 40, 20],
      ],
      ['r>a', 'r>b', 'r>c'],
      { direction: 'TB', twoSided: true, diagramPadding: 10 }
    );
    const m = tidyTreeEngine(g);
    expect(validateLayout(g, m)).toEqual([]);
    expect(m.direction).toBe('TB');

    const r = nodeAt(m, 'r');
    const a = nodeAt(m, 'a');
    const b = nodeAt(m, 'b');
    const c = nodeAt(m, 'c');

    // D283: tie between cut after `a` and cut after `b`; earlier cut wins -> [a] right, [b, c] left.
    expect(a.x - a.width / 2 - (r.x + r.width / 2)).toBe(40);
    expect(r.x - r.width / 2 - (b.x + b.width / 2)).toBe(40);
    expect(r.x - r.width / 2 - (c.x + c.width / 2)).toBe(40);
    // Source order preserved top-to-bottom on left with exact spacing.node (20).
    expect(c.y - c.height / 2 - (b.y + b.height / 2)).toBe(20);
    // Root centred vertically on both sides (no v12 rootY + 20 quirk).
    expect(a.y).toBe(r.y);
    expect((b.y + c.y) / 2).toBe(r.y);

    // 2-point horizontal port-to-port routes.
    const e0 = m.edges.get('e0')!;
    expect(e0.ports).toEqual({ source: 'right', target: 'left' });
    expect(e0.points).toEqual([
      { x: r.x + r.width / 2, y: r.y, axis: 'h' },
      { x: a.x - a.width / 2, y: a.y, axis: 'h' },
    ]);
    const e1 = m.edges.get('e1')!;
    expect(e1.ports).toEqual({ source: 'left', target: 'right' });
    expect(e1.points).toEqual([
      { x: r.x - r.width / 2, y: r.y, axis: 'h' },
      { x: b.x + b.width / 2, y: b.y, axis: 'h' },
    ]);
  });

  it('balances D283 contiguous cuts on unequal subtree heights and trivial child counts', () => {
    // 1 child -> goes right.
    const one = makeGraph(
      [
        ['r', 60, 30],
        ['a', 40, 20],
      ],
      ['r>a'],
      { twoSided: true }
    );
    const mOne = tidyTreeEngine(one);
    expect(validateLayout(one, mOne)).toEqual([]);
    expect(nodeAt(mOne, 'a').x).toBeGreaterThan(nodeAt(mOne, 'r').x);

    // [tall(100), s1(20), s2(20), s3(20)] with spacing.node=20: right=100, left=20+20+20+40=100.
    const heavyFirst = makeGraph(
      [
        ['r', 60, 30],
        ['tall', 40, 100],
        ['s1', 40, 20],
        ['s2', 40, 20],
        ['s3', 40, 20],
      ],
      ['r>tall', 'r>s1', 'r>s2', 'r>s3'],
      { twoSided: true }
    );
    const mFirst = tidyTreeEngine(heavyFirst);
    expect(validateLayout(heavyFirst, mFirst)).toEqual([]);
    expect(nodeAt(mFirst, 'tall').x).toBeGreaterThan(nodeAt(mFirst, 'r').x);
    expect(nodeAt(mFirst, 's1').x).toBeLessThan(nodeAt(mFirst, 'r').x);
    expect(nodeAt(mFirst, 's2').x).toBeLessThan(nodeAt(mFirst, 'r').x);
    expect(nodeAt(mFirst, 's3').x).toBeLessThan(nodeAt(mFirst, 'r').x);
    expect(nodeAt(mFirst, 's1').y).toBeLessThan(nodeAt(mFirst, 's2').y);
    expect(nodeAt(mFirst, 's2').y).toBeLessThan(nodeAt(mFirst, 's3').y);

    // [s1(20), s2(20), s3(20), tall(100)]: cut after s3 gives right=100, left=100.
    const heavyLast = makeGraph(
      [
        ['r', 60, 30],
        ['s1', 40, 20],
        ['s2', 40, 20],
        ['s3', 40, 20],
        ['tall', 40, 100],
      ],
      ['r>s1', 'r>s2', 'r>s3', 'r>tall'],
      { twoSided: true }
    );
    const mLast = tidyTreeEngine(heavyLast);
    expect(validateLayout(heavyLast, mLast)).toEqual([]);
    expect(nodeAt(mLast, 's1').x).toBeGreaterThan(nodeAt(mLast, 'r').x);
    expect(nodeAt(mLast, 's2').x).toBeGreaterThan(nodeAt(mLast, 'r').x);
    expect(nodeAt(mLast, 's3').x).toBeGreaterThan(nodeAt(mLast, 'r').x);
    expect(nodeAt(mLast, 'tall').x).toBeLessThan(nodeAt(mLast, 'r').x);
    expect(nodeAt(mLast, 's1').y).toBeLessThan(nodeAt(mLast, 's2').y);
    expect(nodeAt(mLast, 's2').y).toBeLessThan(nodeAt(mLast, 's3').y);
  });

  it('packs asymmetric two-sided trees strictly tighter vertically than Core band-stacking tree', () => {
    // Both right side (a, b) and left side (c, d) have one deep wide branch next to a shallow leaf.
    // Band stacking reserves 3*80 + 2*20 = 280 plus 20 + 20 = 320 on each side; contour packing
    // tucks the shallow sibling beside the deep branch's parent, keeping total height at 280.
    const g = makeGraph(
      [
        ['r', 60, 30],
        ['a', 40, 20],
        ['a1', 40, 80],
        ['a2', 40, 80],
        ['a3', 40, 80],
        ['b', 40, 20],
        ['c', 40, 20],
        ['c1', 40, 80],
        ['c2', 40, 80],
        ['c3', 40, 80],
        ['d', 40, 20],
      ],
      ['r>a', 'a>a1', 'a>a2', 'a>a3', 'r>b', 'r>c', 'c>c1', 'c>c2', 'c>c3', 'r>d'],
      { direction: 'TB', twoSided: true, diagramPadding: 0 }
    );
    const tidy = tidyTreeEngine(g);
    const band = coreTreeEngine(g);

    expect(validateLayout(g, tidy)).toEqual([]);
    expect(validateLayout(g, band)).toEqual([]);
    expect(tidy.height).toBe(280);
    expect(tidy.height).toBeLessThan(band.height);

    // Grandchildren keep exact spacing.rank clearance and outward facing ports on both sides.
    const a = nodeAt(tidy, 'a');
    const a1 = nodeAt(tidy, 'a1');
    const c = nodeAt(tidy, 'c');
    const c1 = nodeAt(tidy, 'c1');
    expect(a1.x - a1.width / 2 - (a.x + a.width / 2)).toBe(40);
    expect(c.x - c.width / 2 - (c1.x + c1.width / 2)).toBe(40);
    expect(tidy.edges.get('e1')!.ports).toEqual({ source: 'right', target: 'left' });
    expect(tidy.edges.get('e6')!.ports).toEqual({ source: 'left', target: 'right' });
  });

  it('stacks disconnected roots vertically with aligned roots in two-sided mode', () => {
    const g = makeGraph(
      [
        ['r1', 60, 30],
        ['a', 40, 20],
        ['b', 40, 20],
        ['r2', 60, 30],
        ['c', 40, 20],
        ['d', 40, 20],
      ],
      ['r1>a', 'r1>b', 'r2>c', 'r2>d'],
      { twoSided: true, diagramPadding: 0 }
    );
    const m = tidyTreeEngine(g);
    expect(validateLayout(g, m)).toEqual([]);
    const r1 = nodeAt(m, 'r1');
    const r2 = nodeAt(m, 'r2');
    expect(r2.x).toBe(r1.x);
    expect(r2.y - r2.height / 2 - (r1.y + r1.height / 2)).toBe(20);
  });
});

describe('tidyTreeEngine: tidyTree.orientation overrides', () => {
  const ctxWith = (orientation: unknown) => ({
    config: { tidyTree: { orientation } } as never,
  });

  it('forces two-sided layout on a directional graph when orientation is two-sided', () => {
    const g = makeGraph(
      [
        ['r', 80, 40],
        ['a', 40, 20],
        ['b', 40, 20],
        ['c', 40, 20],
      ],
      ['r>a', 'r>b', 'r>c'],
      { direction: 'TB', diagramPadding: 10 }
    );
    const m = tidyTreeEngine(g, ctxWith('two-sided'));
    expect(validateLayout(g, m)).toEqual([]);
    const r = nodeAt(m, 'r');
    expect(nodeAt(m, 'a').x).toBeGreaterThan(r.x);
    expect(nodeAt(m, 'b').x).toBeLessThan(r.x);
    expect(nodeAt(m, 'c').x).toBeLessThan(r.x);
    expect(m.edges.get('e0')!.ports).toEqual({ source: 'right', target: 'left' });
    expect(m.edges.get('e1')!.ports).toEqual({ source: 'left', target: 'right' });
  });

  it.each(['TB', 'BT', 'LR', 'RL'] as const)(
    'forces %s orientation over both graph.twoSided and graph.direction',
    (orientation) => {
      const oppositeDir: Dir = orientation === 'TB' ? 'LR' : 'TB';
      const twoSidedGraph = makeGraph(
        [
          ['r', 80, 40],
          ['a', 40, 20],
          ['b', 40, 20],
        ],
        ['r>a', 'r>b'],
        { direction: oppositeDir, twoSided: true, diagramPadding: 8 }
      );
      const explicitDirGraph = makeGraph(
        [
          ['r', 80, 40],
          ['a', 40, 20],
          ['b', 40, 20],
        ],
        ['r>a', 'r>b'],
        { direction: orientation, diagramPadding: 8 }
      );
      const overridden = tidyTreeEngine(twoSidedGraph, ctxWith(orientation));
      const expected = tidyTreeEngine(explicitDirGraph);

      expect(validateLayout(twoSidedGraph, overridden)).toEqual([]);
      expect(overridden.direction).toBe(orientation);
      expect([...overridden.nodes]).toEqual([...expected.nodes]);
      expect([...overridden.edges]).toEqual([...expected.edges]);
    }
  );

  it.each(['diagonal', 'tb', 42, null] as const)(
    'falls back to auto and records one TIDY_TREE_CONFIG_IGNORED warning for invalid orientation %s',
    (invalid) => {
      const twoSided = makeGraph(
        [
          ['r', 80, 40],
          ['a', 40, 20],
          ['b', 40, 20],
        ],
        ['r>a', 'r>b'],
        { direction: 'TB', twoSided: true, diagramPadding: 8 }
      );
      const config = { tidyTree: { orientation: invalid } } as never;
      const warnings: { code: string; message: string }[] = [];
      const fallback = tidyTreeEngine(twoSided, { config });
      tidyTreeExtension.postLayout?.(
        {} as never,
        {
          config,
          warn: (w: { code: string; message: string }) => warnings.push(w),
        } as never
      );

      const expected = tidyTreeEngine(twoSided, ctxWith('auto'));
      expect(validateLayout(twoSided, fallback)).toEqual([]);
      expect([...fallback.nodes]).toEqual([...expected.nodes]);
      expect(warnings).toHaveLength(1);
      expect(warnings[0]?.code).toBe('TIDY_TREE_CONFIG_IGNORED');
      expect(warnings[0]?.message).toContain('tidyTree.orientation');
    }
  );

  it('reports invalid orientation directly through ctx.warn without postLayout or duplication', () => {
    const g = makeGraph(
      [
        ['r', 80, 40],
        ['a', 40, 20],
        ['b', 40, 20],
      ],
      ['r>a', 'r>b'],
      { direction: 'LR', diagramPadding: 8 }
    );
    const config = { tidyTree: { orientation: 'diagonal' } } as never;
    const warnings: { code: string; message: string }[] = [];
    const warn = (w: { code: string; message: string }) => {
      warnings.push(w);
    };

    const model = tidyTreeEngine(g, { config, warn });
    expect(validateLayout(g, model)).toEqual([]);
    expect(warnings).toHaveLength(1);
    expect(warnings[0]?.code).toBe('TIDY_TREE_CONFIG_IGNORED');
    expect(warnings[0]?.message).toContain('tidyTree.orientation');

    // Calling postLayout afterwards must not emit a duplicate warning.
    tidyTreeExtension.postLayout?.({} as never, { config, warn } as never);
    expect(warnings).toHaveLength(1);
  });
});

describe('tidyTreeEngine: stepped orthogonal bus edge routing', () => {
  it.each([
    { dir: 'TB' as const, vertical: true, ports: { source: 'bottom', target: 'top' } },
    { dir: 'BT' as const, vertical: true, ports: { source: 'top', target: 'bottom' } },
    { dir: 'LR' as const, vertical: false, ports: { source: 'right', target: 'left' } },
    { dir: 'RL' as const, vertical: false, ports: { source: 'left', target: 'right' } },
  ])(
    'emits 4-point shared-midpoint orthogonal bus routes in $dir mode',
    ({ dir, vertical, ports }) => {
      const g = makeGraph(
        [
          ['r', 80, 40],
          ['a', 60, 30],
          ['b', 60, 30],
          ['c', 60, 30],
        ],
        ['r>a', 'r>b', 'r>c'],
        { direction: dir, routing: 'stepped', diagramPadding: 10 }
      );
      const m = tidyTreeEngine(g);
      expect(validateLayout(g, m)).toEqual([]);

      const axes = vertical ? ['v', 'v', 'h', 'v'] : ['h', 'h', 'v', 'h'];
      const mids = new Set<number>();
      for (const id of ['e0', 'e1', 'e2']) {
        const edge = m.edges.get(id)!;
        expect(edge.ports).toEqual(ports);
        expect(edge.points).toHaveLength(4);
        expect(edge.points.map((p) => p.axis)).toEqual(axes);

        const p0 = edge.points[0]!;
        const p1 = edge.points[1]!;
        const p2 = edge.points[2]!;
        const p3 = edge.points[3]!;
        if (vertical) {
          const midY = (p0.y + p3.y) / 2;
          expect(p1).toMatchObject({ x: p0.x, y: midY });
          expect(p2).toMatchObject({ x: p3.x, y: midY });
          mids.add(midY);
        } else {
          const midX = (p0.x + p3.x) / 2;
          expect(p1).toMatchObject({ x: midX, y: p0.y });
          expect(p2).toMatchObject({ x: midX, y: p3.y });
          mids.add(midX);
        }
      }
      expect(mids.size).toBe(1);
    }
  );

  it('emits 4-point orthogonal bus routes on both sides in two-sided mode', () => {
    const g = makeGraph(
      [
        ['r', 80, 40],
        ['a', 40, 20],
        ['b', 40, 20],
        ['c', 40, 20],
        ['d', 40, 20],
      ],
      ['r>a', 'r>b', 'r>c', 'r>d'],
      { direction: 'TB', twoSided: true, routing: 'stepped', diagramPadding: 10 }
    );
    const m = tidyTreeEngine(g);
    expect(validateLayout(g, m)).toEqual([]);

    const rightMids = new Set<number>();
    const leftMids = new Set<number>();
    for (const id of ['e0', 'e1', 'e2', 'e3']) {
      const edge = m.edges.get(id)!;
      expect(edge.points).toHaveLength(4);
      expect(edge.points.map((p) => p.axis)).toEqual(['h', 'h', 'v', 'h']);
      const p0 = edge.points[0]!;
      const p1 = edge.points[1]!;
      const p2 = edge.points[2]!;
      const p3 = edge.points[3]!;
      const midX = (p0.x + p3.x) / 2;
      expect(p1).toMatchObject({ x: midX, y: p0.y });
      expect(p2).toMatchObject({ x: midX, y: p3.y });
      if (edge.ports.source === 'right') rightMids.add(midX);
      else leftMids.add(midX);
    }
    expect(rightMids.size).toBe(1);
    expect(leftMids.size).toBe(1);
  });

  it.each([undefined, 'curved', 'straight'] as const)(
    'keeps 2-point port-to-port routes when routing is %s',
    (routing) => {
      const base = makeGraph(
        [
          ['r', 80, 40],
          ['a', 40, 20],
          ['b', 40, 20],
        ],
        ['r>a', 'r>b'],
        { direction: 'TB', ...(routing ? { routing } : {}) }
      );
      const directional = tidyTreeEngine(base);
      const twoSided = tidyTreeEngine({ ...base, twoSided: true });
      for (const model of [directional, twoSided]) {
        for (const edge of model.edges.values()) {
          expect(edge.points).toHaveLength(2);
        }
      }
    }
  );
});

describe('tidyTreeEngine: D285 spanning forests and non-tree graphs', () => {
  it('picks the first incoming edge as the tree edge in a multi-parent diamond and routes extra edges cleanly', () => {
    const g = makeGraph(
      [
        ['r', 60, 30],
        ['a', 60, 30],
        ['b', 60, 30],
        ['c', 60, 30],
      ],
      ['r>a', 'r>b', 'b>c', 'a>c'],
      { direction: 'TB', routing: 'stepped', diagramPadding: 10 }
    );
    const m = tidyTreeEngine(g);
    expect(validateLayout(g, m)).toEqual([]);

    const b = nodeAt(m, 'b');
    const c = nodeAt(m, 'c');
    // `b>c` is first incoming edge to `c`, so `c` sits directly under `b` (same x, one rank below).
    expect(c.x).toBe(b.x);
    expect(c.y - c.height / 2 - (b.y + b.height / 2)).toBe(40);
    // Tree edge `b>c` is stepped (4 points); non-tree edge `a>c` is straight border-to-border (2 points).
    expect(m.edges.get('e2')!.points).toHaveLength(4);
    expect(m.edges.get('e3')!.points).toHaveLength(2);
  });

  it('breaks cycles deterministically at the earliest node in source order and routes back edges and self-loops', () => {
    const g = makeGraph(
      [
        ['a', 40, 20],
        ['b', 40, 20],
        ['c', 40, 20],
      ],
      ['b>c', 'c>a', 'a>b', 'b>b'],
      { direction: 'TB', diagramPadding: 10 }
    );
    const m = tidyTreeEngine(g);
    expect(validateLayout(g, m)).toEqual([]);

    // `a` is earliest in source order -> root; chain is a -> b -> c.
    const [a, b, c] = [nodeAt(m, 'a'), nodeAt(m, 'b'), nodeAt(m, 'c')];
    expect(b.y - b.height / 2 - (a.y + a.height / 2)).toBe(40);
    expect(c.y - c.height / 2 - (b.y + b.height / 2)).toBe(40);
    // Back edge `c>a` is 2-point border-to-border; self-loop `b>b` is a 4-point right-side loop.
    expect(m.edges.get('e1')!.points).toHaveLength(2);
    expect(m.edges.get('e3')!.points).toHaveLength(4);
    expect(m.edges.get('e3')!.ports).toEqual({ source: 'right', target: 'right' });
  });

  it.each(['TB', 'BT', 'LR', 'RL'] as const)(
    'places disconnected forest trees side by side separated by spacing.node in %s mode',
    (dir) => {
      // Tree 1 has wide children under a narrow root; Tree 2 is a single root node.
      // Disconnected trees must sit side by side by their full bounding boxes, not interleave.
      const g = makeGraph(
        [
          ['r1', 40, 20],
          ['a1', 100, 20],
          ['a2', 100, 20],
          ['r2', 40, 20],
        ],
        ['r1>a1', 'r1>a2'],
        { direction: dir, diagramPadding: 0 }
      );
      const m = tidyTreeEngine(g);
      expect(validateLayout(g, m)).toEqual([]);

      const [r1, a2, r2] = [nodeAt(m, 'r1'), nodeAt(m, 'a2'), nodeAt(m, 'r2')];
      if (dir === 'TB' || dir === 'BT') {
        expect(r2.y).toBe(r1.y);
        // Tree 1 right edge is `a2.x + a2.width / 2`; Tree 2 left edge sits spacing.node (20) past it.
        expect(r2.x - r2.width / 2 - (a2.x + a2.width / 2)).toBe(20);
      } else {
        expect(r2.x).toBe(r1.x);
        // Tree 1 bottom edge is `a2.y + a2.height / 2`; Tree 2 top edge sits spacing.node (20) past it.
        expect(r2.y - r2.height / 2 - (a2.y + a2.height / 2)).toBe(20);
      }
    }
  );

  it('orders children in graph.edges source order even when graph.nodes is declared in another order (D285)', () => {
    const tb = makeGraph(
      [
        ['root', 60, 30],
        ['second', 60, 30],
        ['first', 60, 30],
      ],
      ['root>first', 'root>second'],
      { direction: 'TB', diagramPadding: 10 }
    );
    const mTb = tidyTreeEngine(tb);
    expect(validateLayout(tb, mTb)).toEqual([]);
    expect(nodeAt(mTb, 'first').x).toBeLessThan(nodeAt(mTb, 'second').x);

    const lr = makeGraph(
      [
        ['root', 60, 30],
        ['second', 60, 30],
        ['first', 60, 30],
      ],
      ['root>first', 'root>second'],
      { direction: 'LR', diagramPadding: 10 }
    );
    const mLr = tidyTreeEngine(lr);
    expect(validateLayout(lr, mLr)).toEqual([]);
    expect(nodeAt(mLr, 'first').y).toBeLessThan(nodeAt(mLr, 'second').y);

    const twoSided = makeGraph(
      [
        ['root', 60, 30],
        ['third', 40, 20],
        ['second', 40, 20],
        ['first', 40, 20],
      ],
      ['root>first', 'root>second', 'root>third'],
      { direction: 'TB', twoSided: true, diagramPadding: 10 }
    );
    const mTwo = tidyTreeEngine(twoSided);
    expect(validateLayout(twoSided, mTwo)).toEqual([]);
    // D283: first branch (`first`) goes right; `second` then `third` stack top-to-bottom on left.
    expect(nodeAt(mTwo, 'first').x).toBeGreaterThan(nodeAt(mTwo, 'root').x);
    expect(nodeAt(mTwo, 'second').x).toBeLessThan(nodeAt(mTwo, 'root').x);
    expect(nodeAt(mTwo, 'third').x).toBeLessThan(nodeAt(mTwo, 'root').x);
    expect(nodeAt(mTwo, 'second').y).toBeLessThan(nodeAt(mTwo, 'third').y);
  });

  it('routes non-tree edges between zero-width aligned boxes without NaN', () => {
    const g = makeGraph(
      [
        ['r', 40, 20],
        ['a', 0, 10],
        ['b', 0, 10],
        ['c', 40, 10],
        ['d', 40, 10],
      ],
      ['r>a', 'r>b', 'r>c', 'r>d', 'a>b'],
      { direction: 'LR', twoSided: true }
    );
    const m = tidyTreeEngine(g);
    expect(validateLayout(g, m)).toEqual([]);
    expect(m.edges.get('e4')!.ports).toEqual({ source: 'bottom', target: 'top' });
  });
});

describe('tidyTreeEngine: edge labels (label, startLabel, endLabel)', () => {
  it('widens the level gap for large tree edge labels in TB, LR, and two-sided modes', () => {
    const tb = makeGraph(
      [
        ['r', 60, 30],
        ['a', 60, 30],
      ],
      ['r>a'],
      { direction: 'TB' }
    );
    tb.edges[0]!.label = { width: 50, height: 90 };
    const mTb = tidyTreeEngine(tb);
    expect(validateLayout(tb, mTb)).toEqual([]);
    const [rTb, aTb] = [nodeAt(mTb, 'r'), nodeAt(mTb, 'a')];
    expect(aTb.y - aTb.height / 2 - (rTb.y + rTb.height / 2)).toBeGreaterThanOrEqual(90);

    const lr = makeGraph(
      [
        ['r', 40, 20],
        ['a', 40, 20],
      ],
      ['r>a'],
      { direction: 'LR' }
    );
    lr.edges[0]!.label = { width: 100, height: 16 };
    const mLr = tidyTreeEngine(lr);
    expect(validateLayout(lr, mLr)).toEqual([]);
    const [rLr, aLr] = [nodeAt(mLr, 'r'), nodeAt(mLr, 'a')];
    expect(aLr.x - aLr.width / 2 - (rLr.x + rLr.width / 2)).toBeGreaterThanOrEqual(100);

    const two = makeGraph(
      [
        ['r', 40, 20],
        ['a', 40, 20],
        ['b', 40, 20],
      ],
      ['r>a', 'r>b'],
      { direction: 'LR', twoSided: true }
    );
    two.edges[0]!.label = { width: 110, height: 18 };
    two.edges[1]!.label = { width: 90, height: 18 };
    const mTwo = tidyTreeEngine(two);
    expect(validateLayout(two, mTwo)).toEqual([]);
  });

  it('reserves breadth clearance for tree edge labels next to deep sibling subtrees', () => {
    // Mirrors Core tree's edge-label clearance case: `s` runs beside the `a -> x` edge gap.
    const lr = makeGraph(
      [
        ['r', 40, 20],
        ['p', 40, 20],
        ['a', 40, 20],
        ['s', 300, 20],
        ['x', 40, 20],
      ],
      ['r>p', 'p>a', 'p>s', 'a>x'],
      { direction: 'LR' }
    );
    lr.edges[3]!.label = { width: 40, height: 80 };
    expect(validateLayout(lr, tidyTreeEngine(lr))).toEqual([]);

    const tb = makeGraph(
      [
        ['r', 40, 20],
        ['p', 40, 20],
        ['a', 40, 20],
        ['s', 20, 300],
        ['x', 40, 20],
      ],
      ['r>p', 'p>a', 'p>s', 'a>x'],
      { direction: 'TB' }
    );
    tb.edges[3]!.label = { width: 100, height: 30 };
    expect(validateLayout(tb, tidyTreeEngine(tb))).toEqual([]);
  });

  it.each(['curved', 'stepped'] as const)(
    'places label, startLabel, and endLabel on sibling tree edges without overlap (%s)',
    (routing) => {
      for (const extra of [
        { direction: 'TB' as const },
        { direction: 'LR' as const },
        { direction: 'TB' as const, twoSided: true },
      ]) {
        const g = makeGraph(
          [
            ['r', 80, 40],
            ['a', 60, 30],
            ['b', 60, 30],
            ['c', 60, 30],
          ],
          ['r>a', 'r>b', 'r>c'],
          { ...extra, routing, diagramPadding: 10 }
        );
        for (const e of g.edges) {
          e.label = { width: 44, height: 18 };
          e.startLabel = { width: 24, height: 14 };
          e.endLabel = { width: 24, height: 14 };
        }
        const m = tidyTreeEngine(g);
        expect(validateLayout(g, m)).toEqual([]);
        for (const e of g.edges) {
          const placed = m.edges.get(e.id)!;
          expect(placed.label).toBeDefined();
          expect(placed.startLabel).toBeDefined();
          expect(placed.endLabel).toBeDefined();
        }
      }
    }
  );

  it.each([
    { label: 'TB', extra: { direction: 'TB' as const }, horizontal: false },
    { label: 'BT', extra: { direction: 'BT' as const }, horizontal: false },
    { label: 'LR', extra: { direction: 'LR' as const }, horizontal: true },
    { label: 'RL', extra: { direction: 'RL' as const }, horizontal: true },
  ])(
    'places startLabel beside the parent exit segment and endLabel beside the child entry segment for stepped $label edges',
    ({ extra, horizontal }) => {
      const g = makeGraph(
        [
          ['r', 80, 40],
          ['a', 60, 30],
          ['b', 60, 30],
        ],
        ['r>a', 'r>b'],
        { ...extra, routing: 'stepped', diagramPadding: 10 }
      );
      const startSize = { width: 24, height: 14 };
      const endSize = { width: 24, height: 14 };
      // Label only `r>a` so `sx !== tx` (TB/BT) or `sy !== ty` (LR/RL) without sibling startLabel clash.
      g.edges[0]!.startLabel = startSize;
      g.edges[0]!.label = { width: 44, height: 18 };
      g.edges[0]!.endLabel = endSize;

      const m = tidyTreeEngine(g);
      expect(validateLayout(g, m)).toEqual([]);
      const e0 = m.edges.get('e0')!;
      const p0 = e0.points[0]!;
      const p1 = e0.points[1]!;
      const p2 = e0.points[2]!;
      const p3 = e0.points[3]!;
      const start = e0.startLabel!;
      const mid = e0.label!;
      const end = e0.endLabel!;

      if (!horizontal) {
        expect(p0.x).not.toBeCloseTo(p3.x, 3);
        expect(Math.abs(start.x - p0.x)).toBeGreaterThanOrEqual(startSize.width / 2);
        expect(start.y).toBeGreaterThan(Math.min(p0.y, p1.y));
        expect(start.y).toBeLessThan(Math.max(p0.y, p1.y));
        expect(mid.y).toBeCloseTo(p1.y, 6);
        expect(Math.abs(end.x - p3.x)).toBeGreaterThanOrEqual(endSize.width / 2);
        expect(end.y).toBeGreaterThan(Math.min(p2.y, p3.y));
        expect(end.y).toBeLessThan(Math.max(p2.y, p3.y));
      } else {
        expect(p0.y).not.toBeCloseTo(p3.y, 3);
        expect(Math.abs(start.y - p0.y)).toBeGreaterThanOrEqual(startSize.height / 2);
        expect(start.x).toBeGreaterThan(Math.min(p0.x, p1.x));
        expect(start.x).toBeLessThan(Math.max(p0.x, p1.x));
        expect(mid.x).toBeCloseTo(p1.x, 6);
        expect(Math.abs(end.y - p3.y)).toBeGreaterThanOrEqual(endSize.height / 2);
        expect(end.x).toBeGreaterThan(Math.min(p2.x, p3.x));
        expect(end.x).toBeLessThan(Math.max(p2.x, p3.x));
      }
    }
  );

  it('places startLabel beside the parent exit segment for stepped two-sided edges on both sides', () => {
    const g = makeGraph(
      [
        ['r', 80, 40],
        ['a', 60, 30],
        ['b', 60, 30],
        ['c', 60, 30],
        ['d', 60, 30],
      ],
      ['r>a', 'r>b', 'r>c', 'r>d'],
      { direction: 'TB', twoSided: true, routing: 'stepped', diagramPadding: 10 }
    );
    const startSize = { width: 24, height: 14 };
    const endSize = { width: 24, height: 14 };
    // One labelled edge on the right side (`r>a`) and one on the left side (`r>c`), both off-axis (`sy !== ty`).
    for (const idx of [0, 2]) {
      g.edges[idx]!.startLabel = startSize;
      g.edges[idx]!.label = { width: 40, height: 16 };
      g.edges[idx]!.endLabel = endSize;
    }
    const m = tidyTreeEngine(g);
    expect(validateLayout(g, m)).toEqual([]);
    for (const id of ['e0', 'e2']) {
      const e = m.edges.get(id)!;
      const p0 = e.points[0]!;
      const p1 = e.points[1]!;
      const p2 = e.points[2]!;
      const p3 = e.points[3]!;
      expect(p0.y).not.toBeCloseTo(p3.y, 3);
      expect(Math.abs(e.startLabel!.y - p0.y)).toBeGreaterThanOrEqual(startSize.height / 2);
      expect(e.startLabel!.x).toBeGreaterThan(Math.min(p0.x, p1.x));
      expect(e.startLabel!.x).toBeLessThan(Math.max(p0.x, p1.x));
      expect(e.label!.x).toBeCloseTo(p1.x, 6);
      expect(Math.abs(e.endLabel!.y - p3.y)).toBeGreaterThanOrEqual(endSize.height / 2);
      expect(e.endLabel!.x).toBeGreaterThan(Math.min(p2.x, p3.x));
      expect(e.endLabel!.x).toBeLessThan(Math.max(p2.x, p3.x));
    }
  });

  it('places labels cleanly on non-tree edges and self-loops without overlapping nodes', () => {
    const g = makeGraph(
      [
        ['a', 60, 30],
        ['b', 60, 30],
        ['c', 60, 30],
      ],
      ['a>b', 'b>c', 'c>a', 'b>b'],
      { direction: 'TB', diagramPadding: 10 }
    );
    g.edges[2]!.label = { width: 48, height: 18 };
    g.edges[2]!.startLabel = { width: 20, height: 14 };
    g.edges[2]!.endLabel = { width: 20, height: 14 };
    g.edges[3]!.label = { width: 40, height: 16 };
    g.edges[3]!.startLabel = { width: 18, height: 12 };
    g.edges[3]!.endLabel = { width: 18, height: 12 };
    const m = tidyTreeEngine(g);
    expect(validateLayout(g, m)).toEqual([]);
  });

  it('keeps middle labels on parallel edges between aligned nodes from overlapping', () => {
    const g = makeGraph(
      [
        ['a', 80, 30],
        ['b', 80, 30],
      ],
      ['a>b', 'a>b'],
      { direction: 'TB', diagramPadding: 10 }
    );
    const labelSize = { width: 48, height: 18 };
    g.edges[0]!.label = labelSize;
    g.edges[1]!.label = labelSize;

    const m = tidyTreeEngine(g);
    expect(validateLayout(g, m)).toEqual([]);

    const l0 = m.edges.get('e0')!.label!;
    const l1 = m.edges.get('e1')!.label!;
    const overlapX = Math.abs(l0.x - l1.x) < labelSize.width - 0.25;
    const overlapY = Math.abs(l0.y - l1.y) < labelSize.height - 0.25;
    expect(overlapX && overlapY).toBe(false);
  });

  it('places a back-edge label clear of a 6000px-wide blocking node instead of falling back to an overlapping anchor', () => {
    const g = makeGraph(
      [
        ['a', 60, 30],
        ['wide', 6000, 40],
        ['c', 60, 30],
      ],
      ['a>wide', 'wide>c', 'c>a'],
      { direction: 'TB', diagramPadding: 10 }
    );
    // Label height 10 -> ring step = 14 -> 200 rings = 2800 < 3000 half-width of `wide`.
    g.edges[2]!.label = { width: 20, height: 10 };

    const m = tidyTreeEngine(g);
    expect(validateLayout(g, m)).toEqual([]);
  });

  it('keeps startLabel and endLabel clear of own startMarker, endMarker, and graph.headRoom', () => {
    const g = makeGraph(
      [
        ['owner', 90, 40],
        ['part', 90, 40],
      ],
      ['owner>part'],
      { direction: 'TB', headRoom: 22, diagramPadding: 10 }
    );
    const startMarker = { length: 18, width: 12 };
    const endMarker = { length: 10, width: 12 };
    const startLabel = { width: 20, height: 14 };
    const endLabel = { width: 20, height: 14 };
    g.edges[0]!.startMarker = startMarker;
    g.edges[0]!.endMarker = endMarker;
    g.edges[0]!.startLabel = startLabel;
    g.edges[0]!.endLabel = endLabel;

    const m = tidyTreeEngine(g);
    expect(validateLayout(g, m)).toEqual([]);

    const e = m.edges.get('e0')!;
    const p0 = e.points[0]!;
    const pLast = e.points.at(-1)!;
    // startLabel sits past startMarker.length (18) from source port and beside the vertical segment.
    expect(e.startLabel!.y - startLabel.height / 2).toBeGreaterThanOrEqual(
      p0.y + startMarker.length
    );
    expect(Math.abs(e.startLabel!.x - p0.x)).toBeGreaterThanOrEqual(startLabel.width / 2);
    // endLabel sits past Math.max(endMarker.length=10, headRoom=22) = 22 before target port.
    expect(e.endLabel!.y + endLabel.height / 2).toBeLessThanOrEqual(pLast.y - 22);
    expect(Math.abs(e.endLabel!.x - pLast.x)).toBeGreaterThanOrEqual(endLabel.width / 2);
  });

  it('keeps an edge end label clear of an adjacent edge marker box', () => {
    const g = makeGraph(
      [
        ['owner', 80, 40],
        ['a', 60, 30],
        ['b', 60, 30],
      ],
      ['owner>a', 'owner>b'],
      { direction: 'TB', routing: 'stepped', diagramPadding: 10 }
    );
    const wideMarker = { length: 24, width: 40 };
    const labelSize = { width: 24, height: 14 };
    // e0 carries a wide source diamond; e1 shares the source exit port and carries a startLabel.
    g.edges[0]!.startMarker = wideMarker;
    g.edges[1]!.startLabel = labelSize;

    const m = tidyTreeEngine(g);
    expect(validateLayout(g, m)).toEqual([]);

    const e0 = m.edges.get('e0')!;
    const e1 = m.edges.get('e1')!;
    const p0 = e0.points[0]!;
    // Marker box on e0: centred on p0.x, width=40, extending down length=24 from p0.y.
    const markerBox = {
      x0: p0.x - wideMarker.width / 2,
      y0: p0.y,
      x1: p0.x + wideMarker.width / 2,
      y1: p0.y + wideMarker.length,
    };
    const l = e1.startLabel!;
    const labelBox = {
      x0: l.x - labelSize.width / 2,
      y0: l.y - labelSize.height / 2,
      x1: l.x + labelSize.width / 2,
      y1: l.y + labelSize.height / 2,
    };
    const overlapX = labelBox.x0 < markerBox.x1 - 0.25 && markerBox.x0 < labelBox.x1 - 0.25;
    const overlapY = labelBox.y0 < markerBox.y1 - 0.25 && markerBox.y0 < labelBox.y1 - 0.25;
    expect(overlapX && overlapY).toBe(false);
  });
});

describe('tidyTreeEngine: group boxes, titles, empty groups, and border edges', () => {
  it('wraps member nodes plus padding and centres the group title in top padding by default', () => {
    const g: LayoutGraph = {
      direction: 'LR',
      nodes: [
        { id: 'r', width: 40, height: 20 },
        { id: 'a', width: 40, height: 20, parent: 'g' },
        { id: 'b', width: 40, height: 20, parent: 'g' },
      ],
      edges: [
        { id: 'e0', source: 'r', target: 'a', minLen: 1 },
        { id: 'e1', source: 'a', target: 'b', minLen: 1 },
      ],
      groups: [
        {
          id: 'g',
          padding: { top: 20, right: 6, bottom: 8, left: 10 },
          title: { width: 40, height: 12 },
        },
      ],
      spacing: SPACING,
      diagramPadding: 5,
    };
    const m = tidyTreeEngine(g);
    expect(validateLayout(g, m)).toEqual([]);

    const box = m.groups.get('g')!;
    const [a, b] = [nodeAt(m, 'a'), nodeAt(m, 'b')];
    expect(box.width).toBe(b.x + b.width / 2 - (a.x - a.width / 2) + 16);
    expect(box.height).toBe(20 + 28);
    expect(box.title).toEqual({ x: box.x, y: box.y - box.height / 2 + 10 });
  });

  it('keeps nested groups clear of external parents and sibling groups clear of each other', () => {
    for (const extra of [
      { direction: 'TB' as const },
      { direction: 'LR' as const },
      { direction: 'TB' as const, twoSided: true },
    ]) {
      const g: LayoutGraph = {
        ...extra,
        nodes: [
          { id: 'r', width: 60, height: 30 },
          { id: 'a', width: 50, height: 24, parent: 'inner' },
          { id: 'a1', width: 50, height: 24, parent: 'inner' },
          { id: 'b', width: 50, height: 24, parent: 'g2' },
          { id: 'b1', width: 50, height: 24, parent: 'g2' },
        ],
        edges: [
          { id: 'e0', source: 'r', target: 'a', minLen: 1 },
          { id: 'e1', source: 'a', target: 'a1', minLen: 1 },
          { id: 'e2', source: 'r', target: 'b', minLen: 1 },
          { id: 'e3', source: 'b', target: 'b1', minLen: 1 },
        ],
        groups: [
          {
            id: 'outer',
            padding: { top: 36, right: 16, bottom: 16, left: 16 },
            title: { width: 120, height: 16 },
          },
          {
            id: 'inner',
            parent: 'outer',
            padding: { top: 32, right: 12, bottom: 12, left: 12 },
            title: { width: 80, height: 14 },
          },
          {
            id: 'g2',
            padding: { top: 36, right: 16, bottom: 16, left: 16 },
            title: { width: 140, height: 16 },
          },
        ],
        spacing: SPACING,
        diagramPadding: 10,
      };
      const m = tidyTreeEngine(g);
      expect(validateLayout(g, m)).toEqual([]);
      expect(m.groups.size).toBe(3);
    }
  });

  it.each([
    { pos: 'top-left' as const, xSide: -1, low: false },
    { pos: 'top-center' as const, xSide: 0, low: false },
    { pos: 'top-right' as const, xSide: 1, low: false },
    { pos: 'bottom-left' as const, xSide: -1, low: true },
    { pos: 'bottom-center' as const, xSide: 0, low: true },
    { pos: 'bottom-right' as const, xSide: 1, low: true },
  ])(
    'positions group title according to Core convention for $pos and widens for wide titles',
    ({ pos, xSide, low }) => {
      const pad = { top: 24, right: 14, bottom: 20, left: 10 };
      const title = { width: 140, height: 14 };
      const g: LayoutGraph = {
        direction: 'TB',
        nodes: [{ id: 'a', width: 40, height: 20, parent: 'g' }],
        edges: [],
        groups: [{ id: 'g', padding: pad, title, titlePosition: pos }],
        spacing: SPACING,
      };
      const m = tidyTreeEngine(g);
      expect(validateLayout(g, m)).toEqual([]);
      const box = m.groups.get('g')!;
      expect(box.width).toBe(title.width + pad.left + pad.right);
      const x0 = box.x - box.width / 2;
      const x1 = box.x + box.width / 2;
      const y0 = box.y - box.height / 2;
      const y1 = box.y + box.height / 2;
      const expectedY = low ? y1 - pad.bottom / 2 : y0 + pad.top / 2;
      const expectedX =
        xSide < 0
          ? x0 + pad.left + title.width / 2
          : xSide > 0
            ? x1 - pad.right - title.width / 2
            : box.x;
      expect(box.title.x).toBeCloseTo(expectedX, 6);
      expect(box.title.y).toBeCloseTo(expectedY, 6);
    }
  );

  it.each(['LR', 'RL'] as const)(
    'keeps wide group titles clear of external parents and external children in %s mode',
    (direction) => {
      const pad = { top: 24, right: 12, bottom: 12, left: 12 };
      const title = { width: 260, height: 16 };
      const g: LayoutGraph = {
        direction,
        nodes: [
          { id: 'r', width: 60, height: 30 },
          { id: 'a', width: 40, height: 20, parent: 'grp' },
          { id: 'c', width: 40, height: 20 },
          { id: 'b', width: 40, height: 20 },
        ],
        edges: [
          { id: 'e0', source: 'r', target: 'a', minLen: 1 },
          { id: 'e1', source: 'a', target: 'c', minLen: 1 },
          { id: 'e2', source: 'r', target: 'b', minLen: 1 },
        ],
        groups: [{ id: 'grp', padding: pad, title, titlePosition: 'top-left' }],
        spacing: SPACING,
        diagramPadding: 10,
      };
      const m = tidyTreeEngine(g);
      expect(validateLayout(g, m)).toEqual([]);
      const box = m.groups.get('grp')!;
      expect(box.width).toBeGreaterThanOrEqual(title.width + pad.left + pad.right);
      expect(box.title.x).toBeCloseTo(box.x - box.width / 2 + pad.left + title.width / 2, 6);
      expect(box.title.y).toBeCloseTo(box.y - box.height / 2 + pad.top / 2, 6);
    }
  );

  it('keeps wide group titles clear of external parents and children on both sides in two-sided mode', () => {
    const pad = { top: 24, right: 12, bottom: 12, left: 12 };
    const title = { width: 260, height: 16 };
    const g: LayoutGraph = {
      direction: 'TB',
      twoSided: true,
      nodes: [
        { id: 'r', width: 60, height: 30 },
        { id: 'a', width: 40, height: 20, parent: 'gRight' },
        { id: 'aOut', width: 40, height: 20 },
        { id: 'b', width: 40, height: 20, parent: 'gLeft' },
        { id: 'bOut', width: 40, height: 20 },
      ],
      edges: [
        { id: 'e0', source: 'r', target: 'a', minLen: 1 },
        { id: 'e1', source: 'a', target: 'aOut', minLen: 1 },
        { id: 'e2', source: 'r', target: 'b', minLen: 1 },
        { id: 'e3', source: 'b', target: 'bOut', minLen: 1 },
      ],
      groups: [
        { id: 'gRight', padding: pad, title },
        { id: 'gLeft', padding: pad, title },
      ],
      spacing: SPACING,
      diagramPadding: 10,
    };
    const m = tidyTreeEngine(g);
    expect(validateLayout(g, m)).toEqual([]);
    expect(m.groups.get('gRight')!.width).toBeGreaterThanOrEqual(
      title.width + pad.left + pad.right
    );
    expect(m.groups.get('gLeft')!.width).toBeGreaterThanOrEqual(title.width + pad.left + pad.right);
  });

  it('keeps nested groups with wide titles clear of external parents and children in LR mode', () => {
    const g: LayoutGraph = {
      direction: 'LR',
      nodes: [
        { id: 'r', width: 60, height: 30 },
        { id: 'a', width: 40, height: 20, parent: 'inner' },
        { id: 'c', width: 40, height: 20 },
      ],
      edges: [
        { id: 'e0', source: 'r', target: 'a', minLen: 1 },
        { id: 'e1', source: 'a', target: 'c', minLen: 1 },
      ],
      groups: [
        {
          id: 'outer',
          padding: { top: 28, right: 14, bottom: 14, left: 14 },
          title: { width: 320, height: 16 },
        },
        {
          id: 'inner',
          parent: 'outer',
          padding: { top: 24, right: 10, bottom: 10, left: 10 },
          title: { width: 220, height: 14 },
        },
      ],
      spacing: SPACING,
      diagramPadding: 10,
    };
    const m = tidyTreeEngine(g);
    expect(validateLayout(g, m)).toEqual([]);
  });

  it('places empty groups both alone (0 nodes) and below populated groups', () => {
    const onlyEmpty: LayoutGraph = {
      direction: 'TB',
      nodes: [],
      edges: [],
      groups: [
        {
          id: 'outer',
          padding: { top: 20, right: 10, bottom: 10, left: 10 },
          title: { width: 60, height: 12 },
        },
        { id: 'inner', parent: 'outer', padding: { top: 12, right: 8, bottom: 8, left: 8 } },
      ],
      spacing: SPACING,
      diagramPadding: 8,
    };
    const mEmpty = tidyTreeEngine(onlyEmpty);
    expect(validateLayout(onlyEmpty, mEmpty)).toEqual([]);
    expect(mEmpty.groups.size).toBe(2);

    const mixed: LayoutGraph = {
      direction: 'TB',
      nodes: [{ id: 'r', width: 40, height: 20, parent: 'g1' }],
      edges: [],
      groups: [
        { id: 'g1', padding: { top: 10, right: 10, bottom: 40, left: 10 } },
        { id: 'g2', padding: { top: 10, right: 10, bottom: 10, left: 10 } },
      ],
      spacing: SPACING,
    };
    const mMixed = tidyTreeEngine(mixed);
    expect(validateLayout(mixed, mMixed)).toEqual([]);
    const [g1, g2] = [mMixed.groups.get('g1')!, mMixed.groups.get('g2')!];
    expect(g2.y - g2.height / 2 - (g1.y + g1.height / 2)).toBe(SPACING.node);
  });

  it('includes nested empty subgroups when separating forest roots in LR mode', () => {
    const g: LayoutGraph = {
      direction: 'LR',
      nodes: [
        { id: 'a', width: 60, height: 30, parent: 'g' },
        { id: 'b', width: 60, height: 30 },
      ],
      edges: [],
      groups: [
        {
          id: 'g',
          padding: { top: 20, right: 12, bottom: 12, left: 12 },
          title: { width: 40, height: 12 },
        },
        {
          id: 'emptySub',
          parent: 'g',
          padding: { top: 20, right: 10, bottom: 10, left: 10 },
          title: { width: 220, height: 14 },
        },
      ],
      spacing: SPACING,
      diagramPadding: 10,
    };
    const m = tidyTreeEngine(g);
    expect(validateLayout(g, m)).toEqual([]);
    expect(m.groups.size).toBe(2);
  });

  it.each(['LR', 'RL', 'TB'] as const)(
    'keeps non-member B outside group G when a %s chain A -> B -> C re-enters G',
    (direction) => {
      const g: LayoutGraph = {
        direction,
        nodes: [
          { id: 'A', width: 50, height: 24, parent: 'G' },
          { id: 'B', width: 50, height: 24 },
          { id: 'C', width: 50, height: 24, parent: 'G' },
        ],
        edges: [
          { id: 'e0', source: 'A', target: 'B', minLen: 1 },
          { id: 'e1', source: 'B', target: 'C', minLen: 1 },
        ],
        groups: [
          {
            id: 'G',
            padding: { top: 24, right: 12, bottom: 12, left: 12 },
            title: { width: 100, height: 14 },
          },
        ],
        spacing: SPACING,
        diagramPadding: 10,
      };
      const m = tidyTreeEngine(g);
      expect(validateLayout(g, m)).toEqual([]);
    }
  );

  it.each(['TB', 'LR'] as const)(
    'keeps non-member sibling b outside group g shared by a and c without stretching g (%s)',
    (direction) => {
      const g: LayoutGraph = {
        direction,
        nodes: [
          { id: 'r', width: 60, height: 30 },
          { id: 'a', width: 50, height: 24, parent: 'g' },
          { id: 'b', width: 50, height: 24 },
          { id: 'c', width: 50, height: 24, parent: 'g' },
          { id: 'd', width: 50, height: 24 },
        ],
        edges: [
          { id: 'e0', source: 'r', target: 'a', minLen: 1 },
          { id: 'e1', source: 'r', target: 'b', minLen: 1 },
          { id: 'e2', source: 'r', target: 'c', minLen: 1 },
          { id: 'e3', source: 'r', target: 'd', minLen: 1 },
        ],
        groups: [
          {
            id: 'g',
            padding: { top: 20, right: 12, bottom: 12, left: 12 },
            title: { width: 60, height: 14 },
          },
        ],
        spacing: SPACING,
        diagramPadding: 10,
      };
      const m = tidyTreeEngine(g);
      expect(validateLayout(g, m)).toEqual([]);
      // `c` must not be shifted away from `a` alongside `b`: `g` stays at its natural 3-slot span.
      const grp = m.groups.get('g')!;
      if (direction === 'TB') {
        expect(grp.width).toBeLessThanOrEqual(50 * 3 + 20 * 2 + 12 * 2);
      } else {
        expect(grp.height).toBeLessThanOrEqual(24 * 3 + 20 * 2 + 20 + 12);
      }
    }
  );

  it.each(['TB', 'LR'] as const)(
    'keeps non-member b outside shared group G when sibling subtrees both contain members of G (%s)',
    (direction) => {
      const g: LayoutGraph = {
        direction,
        nodes: [
          { id: 'r', width: 60, height: 30 },
          { id: 'a', width: 50, height: 24, parent: 'G' },
          { id: 'b', width: 50, height: 24 },
          { id: 'c', width: 50, height: 24, parent: 'G' },
        ],
        edges: [
          { id: 'e0', source: 'r', target: 'a', minLen: 1 },
          { id: 'e1', source: 'r', target: 'b', minLen: 1 },
          { id: 'e2', source: 'b', target: 'c', minLen: 1 },
        ],
        groups: [
          {
            id: 'G',
            padding: { top: 24, right: 12, bottom: 12, left: 12 },
            title: { width: 80, height: 14 },
          },
        ],
        spacing: SPACING,
        diagramPadding: 10,
      };
      const m = tidyTreeEngine(g);
      expect(validateLayout(g, m)).toEqual([]);
    }
  );

  it('routes group-endpoint edges and border.source / border.target edges onto group borders', () => {
    const g: LayoutGraph = {
      direction: 'LR',
      nodes: [
        { id: 'a', width: 50, height: 24, parent: 'g1' },
        { id: 'b', width: 50, height: 24, parent: 'g2' },
        { id: 'c', width: 50, height: 24, parent: 'g2' },
      ],
      edges: [
        { id: 'eGroup', source: 'g1', target: 'g2', minLen: 1 },
        {
          id: 'eBorder',
          source: 'a',
          target: 'b',
          minLen: 1,
          border: { source: true, target: true },
        },
        { id: 'eInside', source: 'b', target: 'c', minLen: 1 },
      ],
      groups: [
        {
          id: 'g1',
          padding: { top: 20, right: 12, bottom: 12, left: 12 },
          title: { width: 40, height: 12 },
        },
        {
          id: 'g2',
          padding: { top: 20, right: 12, bottom: 12, left: 12 },
          title: { width: 40, height: 12 },
        },
      ],
      spacing: SPACING,
      diagramPadding: 10,
    };
    const m = tidyTreeEngine(g);
    expect(validateLayout(g, m)).toEqual([]);
  });
});

describe('tidyTreeEngine: unsupported LayoutGraph features ignored cleanly', () => {
  it('ignores pin, ports, align, and availableWidth without altering output', () => {
    const plain = makeGraph(
      [
        ['r', 120, 40],
        ['a', 120, 30],
        ['b', 120, 30],
      ],
      ['r>a', 'r>b'],
      { direction: 'LR', diagramPadding: 10 }
    );
    const decorated: LayoutGraph = {
      ...plain,
      nodes: plain.nodes.map((n, i) => ({ ...n, pin: { x: i * 500, y: i * 300 } })),
      edges: plain.edges.map((e, i) => ({
        ...e,
        ports: { source: { offset: 10 + i * 10, side: 'facing' as const } },
      })),
      align: [{ axis: 'row', members: ['r', 'a', 'b'] }],
      availableWidth: 100,
    };

    const baseModel = tidyTreeEngine(plain);
    const ignoredModel = tidyTreeEngine(decorated);
    expect(validateLayout(decorated, ignoredModel)).toEqual([]);
    expect(ignoredModel.width).toBe(baseModel.width);
    expect(ignoredModel.height).toBe(baseModel.height);
    expect(ignoredModel.direction).toBe(baseModel.direction);
    expect([...ignoredModel.nodes]).toEqual([...baseModel.nodes]);
    expect([...ignoredModel.edges]).toEqual([...baseModel.edges]);
  });
});

describe('tidyTreeEngine: review regressions (mermaid-js/mermaid#9078)', () => {
  const span = (model: LayoutModel, id: string): [number, number] => {
    const g = model.groups.get(id)!;
    return [g.y - g.height / 2, g.y + g.height / 2];
  };

  it.each([
    ['X', 'P', 'Y'],
    ['Y', 'X', 'P'],
    ['X', 'Y', 'P'],
    ['P', 'Y', 'X'],
  ])('lays out an empty branch whole before its empty sibling (%s, %s, %s)', (...order) => {
    const pad = (top: number, bottom: number) => ({ top, right: 10, bottom, left: 10 });
    const defs: Record<string, LayoutGraph['groups'][number]> = {
      X: { id: 'X', parent: 'H', padding: pad(20, 10) },
      P: { id: 'P', parent: 'H', padding: pad(20, 50) },
      Y: { id: 'Y', parent: 'P', padding: pad(10, 0) },
    };
    const graph = makeGraph([['n', 40, 20]], []);
    graph.nodes[0]!.parent = 'H';
    graph.groups = [{ id: 'H', padding: pad(20, 10) }, ...order.map((k) => defs[k]!)];
    const model = tidyTreeEngine(graph);
    const [x0, x1] = span(model, 'X');
    const [p0, p1] = span(model, 'P');
    const [y0, y1] = span(model, 'Y');
    expect(x1 <= p0 || p1 <= x0, `X ${x0}–${x1} and P ${p0}–${p1}`).toBe(true);
    expect(y0 >= p0 && y1 <= p1).toBe(true);
  });

  it.each([
    [18, 14, 40],
    [30, 10, 48],
  ])(
    'bends a stepped edge past its only terminal label (marker %i, label %i tall, rank %i)',
    (marker, height, rank) => {
      const graph = makeGraph(
        [
          ['a', 40, 20],
          ['b', 40, 20],
          ['c', 40, 20],
        ],
        ['a>b', 'a>c'],
        { routing: 'stepped', spacing: { node: 20, rank, edge: 10 } }
      );
      graph.edges[0]!.startMarker = { length: marker, width: 10 };
      graph.edges[0]!.startLabel = { width: 24, height };
      const edge = tidyTreeEngine(graph).edges.get('e0')!;
      const bend = edge.points[1]!;
      expect(edge.startLabel!.y + height / 2).toBeLessThanOrEqual(bend.y);
    }
  );

  it('keeps an end label on a short non-tree edge between its ends', () => {
    const graph = makeGraph(
      [
        ['a', 20, 20],
        ['b', 20, 20],
        ['c', 20, 20],
      ],
      ['a>b', 'a>c', 'b>c'],
      { headRoom: 10, spacing: { node: 40, rank: 40, edge: 10 } }
    );
    graph.edges[2]!.endMarker = { length: 60, width: 6 };
    graph.edges[2]!.endLabel = { width: 14, height: 14 };
    const edge = tidyTreeEngine(graph).edges.get('e2')!;
    const [a, b] = [edge.points[0]!, edge.points.at(-1)!];
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    const along =
      ((edge.endLabel!.x - a.x) * (b.x - a.x) + (edge.endLabel!.y - a.y) * (b.y - a.y)) / len;
    expect(along).toBeGreaterThanOrEqual(0);
    expect(along).toBeLessThanOrEqual(len);
  });

  it('never puts a start or end label on its own segment among crowded siblings', () => {
    // Liang–Barsky: whether segment a–b passes through the inside of the label's box.
    const crosses = (
      a: { x: number; y: number },
      b: { x: number; y: number },
      c: { x: number; y: number }
    ): boolean => {
      const [dx, dy] = [b.x - a.x, b.y - a.y];
      let [t0, t1] = [0, 1];
      for (const [p, q] of [
        [-dx, a.x - (c.x - 12)],
        [dx, c.x + 12 - a.x],
        [-dy, a.y - (c.y - 7)],
        [dy, c.y + 7 - a.y],
      ] as const) {
        if (Math.abs(p) < 1e-9) {
          if (q <= 1e-6) return false;
          continue;
        }
        if (p < 0) t0 = Math.max(t0, q / p);
        else t1 = Math.min(t1, q / p);
      }
      return t1 - t0 > 1e-6;
    };
    for (const k of [2, 6])
      for (const dir of ['TB', 'LR'] as const) {
        const kids = Array.from({ length: k }, (_, i) => `c${i}`);
        const graph = makeGraph(
          [['r', 30, 20], ...kids.map((id) => [id, 10, 20] as const)],
          kids.map((id) => `r>${id}`),
          { direction: dir, headRoom: 8, spacing: { node: 0, rank: 30, edge: 10 } }
        );
        for (const e of graph.edges) {
          e.startLabel = { width: 24, height: 14 };
          e.endLabel = { width: 24, height: 14 };
        }
        for (const [id, e] of tidyTreeEngine(graph).edges) {
          const p = e.points;
          expect(crosses(p[0]!, p[1]!, e.startLabel!), `${id} start (${k} ${dir})`).toBe(false);
          expect(crosses(p.at(-2)!, p.at(-1)!, e.endLabel!), `${id} end (${k} ${dir})`).toBe(false);
        }
      }
  });

  it.each([
    ['G1', 'G2'],
    ['G2', 'G1'],
  ] as const)(
    'separates overlapping non-nested groups when a parent-anchored group overlaps a child group (%s before %s)',
    (first, second) => {
      const pad = { top: 10, right: 10, bottom: 10, left: 10 };
      const graph = makeGraph(
        [
          ['r', 120, 20],
          ['a', 40, 20],
          ['b', 40, 20],
        ],
        ['r>a', 'r>b'],
        { direction: 'TB', spacing: { node: 10, rank: 30, edge: 10 } }
      );
      graph.nodes[0]!.parent = 'G1';
      graph.nodes[1]!.parent = 'G2';
      graph.nodes[2]!.parent = 'G1';
      graph.groups = [
        { id: first, padding: pad },
        { id: second, padding: pad },
      ];
      const model = tidyTreeEngine(graph);
      expect(validateLayout(graph, model)).toEqual([]);
      const g1 = model.groups.get('G1')!;
      const g2 = model.groups.get('G2')!;
      const disjoint =
        g1.x + g1.width / 2 <= g2.x - g2.width / 2 + 1e-6 ||
        g2.x + g2.width / 2 <= g1.x - g1.width / 2 + 1e-6;
      expect(disjoint).toBe(true);
    }
  );
});
