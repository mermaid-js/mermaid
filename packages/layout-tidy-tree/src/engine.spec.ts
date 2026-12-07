import { describe, expect, it } from 'vitest';
import type { Dir, LayoutGraph, LayoutModel } from '@mermaid-js/core/layout';
import { validateLayout } from '@mermaid-js/core/layout';
import { tidyTreeEngine } from './engine.ts';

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
    expect(() => tidyTreeEngine(makeGraph([['a', 40, 20]], [], { diagramPadding: -1 }))).toThrow(
      RangeError
    );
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
