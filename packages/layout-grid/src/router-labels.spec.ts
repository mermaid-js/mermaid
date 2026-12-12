/**
 * Labels on the `grid` engine's routes (D877, mermaid-js/mermaid-v13#1651) at the engine's seam,
 * `LayoutGraph` → `LayoutModel`. The cases are those of develop a9d92c6abe's
 * `layout-algorithms/grid/edgeLabels.spec.ts`, `labelSpacing.spec.ts` and
 * `wide-label-crossings.ddlt.spec.ts` by timmy-wright. Develop ran most of them on hand-made
 * routes through `positionGridEdgeLabels`; here the engine makes the routes, so each case is a
 * diagram on the grid that brings the same situation about.
 */
import { describe, expect, it } from 'vitest';
import type { LayoutGraph, LayoutModel, Size } from '@mermaid-js/core/layout';
import { validateLayout } from '@mermaid-js/core/layout';
import {
  edge,
  graph,
  group,
  issues,
  labelRect,
  lay,
  leaf,
  points,
  rect,
  runs,
  through,
} from './router.fixtures.ts';
import { LIMITS } from './router.ts';

const small = { width: 20, height: 20 };

/** A labelled edge across a row, and `n` edges that cross its row from top to bottom. */
const crossed = (label: number, n = 5) =>
  graph(
    [
      leaf('start', { row: 2, column: 1 }),
      leaf('target', { row: 2, column: n + 2 }),
      ...Array.from({ length: n }, (_, i) => [
        leaf(`top-${i}`, { row: 1, column: i + 2 }, undefined, small),
        leaf(`bottom-${i}`, { row: 3, column: i + 2 }, undefined, small),
      ]).flat(),
    ],
    [
      edge('labelled', 'start', 'target', { label: { width: label, height: 20 } }),
      ...Array.from({ length: n }, (_, i) => edge(`v-${i}`, `top-${i}`, `bottom-${i}`)),
    ]
  );

describe('grid labels: on their own edge', () => {
  it('widens the gap between neighbours so a label sits on the straight route', () => {
    const g = graph(
      [leaf('a', { row: 1, column: 1 }), leaf('b', { row: 1, column: 2 })],
      [edge('a-b', 'a', 'b', { label: { width: 120, height: 20 } })]
    );
    const { model } = lay(g);
    const route = points(model, 'a-b');
    const label = labelRect(g, model, 'a-b');
    expect(route).toHaveLength(2);
    expect(model.edges.get('a-b')!.label!.y).toBe(route[0]![1]);
    // 12 px at each end, for the arrowheads.
    expect(label.x0 - rect(model, 'a').x1).toBeGreaterThanOrEqual(12);
    expect(rect(model, 'b').x0 - label.x1).toBeGreaterThanOrEqual(12);
    expect(issues(g, model)).toEqual([]);
  });

  it('puts a label that fits on the run it has, and routes the same without the label', () => {
    const cells = [leaf('a', { row: 1, column: 1 }), leaf('b', { row: 1, column: 3 })];
    const labelled = graph(cells, [edge('a-b', 'a', 'b', { label: { width: 16, height: 10 } })]);
    const plain = graph(cells, [edge('a-b', 'a', 'b')]);
    const { model } = lay(labelled);
    expect(points(model, 'a-b')).toEqual(points(lay(plain).model, 'a-b'));
    expect(through(points(model, 'a-b'), labelRect(labelled, model, 'a-b'))).toBe(true);
    expect(issues(labelled, model)).toEqual([]);
  });

  it('puts a label too long for the middle run of a dogleg on a run that carries it', () => {
    const g = graph(
      [leaf('start', { row: 1, column: 1 }), leaf('end', { row: 2, column: 3 })],
      [edge('dogleg', 'start', 'end', { label: { width: 140, height: 78 } })]
    );
    const { model } = lay(g);
    expect(issues(g, model)).toEqual([]);
    const label = labelRect(g, model, 'dogleg');
    for (const id of ['start', 'end']) {
      const box = rect(model, id);
      const apart =
        label.x1 <= box.x0 || box.x1 <= label.x0 || label.y1 <= box.y0 || box.y1 <= label.y0;
      expect(apart, id).toBe(true);
    }
  });

  it('keeps a labelled self-loop and its label off its box and off its own runs', () => {
    const g = graph(
      [leaf('a', { row: 1, column: 1 })],
      [edge('loop', 'a', 'a', { label: { width: 90, height: 20 } })]
    );
    const { model } = lay(g);
    expect(issues(g, model)).toEqual([]);
    const label = labelRect(g, model, 'loop');
    const box = rect(model, 'a');
    expect(label.x1).toBeLessThanOrEqual(box.x0 - 6);
    const loop = points(model, 'loop');
    expect(loop[0]![0]).toBe(box.x0);
    expect(loop.at(-1)![0]).toBe(box.x0);
    // The label is on the loop's far run.
    expect(Math.min(...loop.map(([x]) => x))).toBe(model.edges.get('loop')!.label!.x);
  });

  /** A box with an edge on each of its four sides and a labelled loop; `parent` puts all in a group. */
  const hub = (label: Size, parent?: string): LayoutGraph =>
    graph(
      [
        leaf('above', { row: 1, column: 2 }, parent),
        leaf('left', { row: 2, column: 1 }, parent),
        leaf('hub', { row: 2, column: 2 }, parent),
        leaf('right', { row: 2, column: 3 }, parent),
        leaf('below', { row: 3, column: 2 }, parent),
      ],
      [
        edge('in-top', 'above', 'hub'),
        edge('in-left', 'left', 'hub'),
        edge('out-right', 'hub', 'right'),
        edge('out-bottom', 'hub', 'below'),
        edge('loop', 'hub', 'hub', { label }),
      ],
      parent ? [group(parent)] : []
    );

  /** Whether the label of `id` has its centre on a run of its edge. */
  const onRoute = (model: LayoutModel, id: string): boolean => {
    const at = model.edges.get(id)!.label!;
    return runs(points(model, id)).some(
      ([a, b]) =>
        at.x >= Math.min(a[0], b[0]) - 0.5 &&
        at.x <= Math.max(a[0], b[0]) + 0.5 &&
        at.y >= Math.min(a[1], b[1]) - 0.5 &&
        at.y <= Math.max(a[1], b[1]) + 0.5
    );
  };

  it('lets a loop that carries its label share a side with another edge', () => {
    const g = hub({ width: 90, height: 20 });
    const { model } = lay(g, { rowGap: 120, columnGap: 240 });
    expect(issues(g, model)).toEqual([]);
    expect(onRoute(model, 'loop')).toBe(true);
    const box = rect(model, 'hub');
    const label = labelRect(g, model, 'loop');
    // On the left side, as v12 has it, clear of the box and of the port of the edge that is there.
    expect(model.edges.get('loop')!.ports).toEqual({ source: 'left', target: 'left' });
    expect(label.x1).toBeLessThanOrEqual(box.x0 - 6);
    const taken = points(model, 'in-left').at(-1)![1];
    for (const end of [points(model, 'loop')[0]!, points(model, 'loop').at(-1)!])
      expect(Math.abs(end[1] - taken)).toBeGreaterThanOrEqual(4);
  });

  it('keeps both ports of a loop that shares a side on that side', () => {
    // The port of the edge from n2 leaves the wider stretch of n3's left side below it: a loop
    // about that stretch must not reach past the corner.
    const g = graph(
      [
        leaf('n0', { row: 1, column: 3 }, undefined, { width: 125, height: 71 }),
        leaf('n1', { row: 2, column: 2 }, undefined, { width: 76, height: 32 }),
        leaf('n2', { row: 3, column: 1 }, undefined, { width: 68, height: 60 }),
        leaf('n3', { row: 3, column: 2 }, undefined, { width: 78, height: 68 }),
      ],
      [
        edge('e0', 'n3', 'n2'),
        edge('e1', 'n0', 'n3'),
        edge('loop', 'n3', 'n3', { label: { width: 181, height: 53 } }),
      ]
    );
    const { model } = lay(g);
    expect(issues(g, model)).toEqual([]);
  });

  it(
    'ends every labelled loop on its box, in 400 small generated diagrams',
    { timeout: 60_000 },
    () => {
      let state = 1;
      // A linear congruential generator (Numerical Recipes), so the diagrams are the same on every run.
      const next = (below: number): number => {
        state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
        return Math.floor((state / 4294967296) * below);
      };
      const bad: string[] = [];
      for (let k = 0; k < 400; k++) {
        const count = 3 + next(4);
        const nodes = Array.from({ length: count }, (_, i) =>
          leaf(`n${i}`, { row: 1 + next(3), column: 1 + next(3) }, undefined, {
            width: 40 + next(100),
            height: 30 + next(50),
          })
        );
        const middle = `n${next(count)}`;
        const edges = Array.from({ length: 1 + next(5) }, (_, i) =>
          edge(`e${i}`, next(2) === 0 ? middle : `n${next(count)}`, `n${next(count)}`)
        ).filter((e) => e.source !== e.target);
        const label = { width: 20 + next(180), height: 14 + next(44) };
        const g = graph(nodes, [...edges, edge('loop', middle, middle, { label })]);
        bad.push(...validateLayout(g, lay(g).model).map((issue) => `${k}: ${issue}`));
      }
      expect(bad).toEqual([]);
    }
  );

  it('carries a label that has no room beside its box on a run of its own, past the box', () => {
    // Fixture 34: neighbours on all four sides, and a label wider than any gap.
    const g = hub({ width: 190, height: 56 });
    const { model } = lay(g, { rowGap: 32, columnGap: 48 });
    expect(issues(g, model)).toEqual([]);
    expect(onRoute(model, 'loop')).toBe(true);
    expect(model.edges.get('loop')!.ports).toEqual({ source: 'left', target: 'left' });
    const label = labelRect(g, model, 'loop');
    for (const id of ['above', 'left', 'hub', 'right', 'below']) {
      const box = rect(model, id);
      const apart =
        label.x1 <= box.x0 || box.x1 <= label.x0 || label.y1 <= box.y0 || box.y1 <= label.y0;
      expect(apart).toBe(true);
    }
  });

  it('places a loop label like any other where nothing that carries it has room', () => {
    // The same boxes in a group: a run long enough for the label would leave the group.
    const g = hub({ width: 190, height: 56 }, 'g');
    const { model } = lay(g, { rowGap: 32, columnGap: 48 });
    expect(issues(g, model)).toEqual([]);
    expect(model.edges.get('loop')!.label).toBeDefined();
    expect(points(model, 'loop')).toHaveLength(4);
  });

  it('keeps end labels clear of every box and of the other labels', () => {
    const g = graph(
      [
        leaf('a', { row: 1, column: 1 }),
        leaf('b', { row: 1, column: 2 }),
        leaf('c', { row: 2, column: 2 }),
      ],
      [
        edge('a-b', 'a', 'b', {
          label: { width: 50, height: 20 },
          startLabel: { width: 10, height: 14 },
          endLabel: { width: 24, height: 14 },
        }),
        edge('a-c', 'a', 'c', {
          startLabel: { width: 10, height: 14 },
          endLabel: { width: 24, height: 14 },
        }),
      ]
    );
    const { model } = lay(g);
    expect(issues(g, model)).toEqual([]);
  });
});

describe('grid labels: other edges', () => {
  it('routes crossing edges around a label on the edge they cross', () => {
    const g = crossed(180);
    const { model } = lay(g);
    expect(issues(g, model)).toEqual([]);
    const label = labelRect(g, model, 'labelled');
    const crossing = Array.from({ length: 5 }, (_, i) => points(model, `v-${i}`));
    for (const route of crossing) expect(through(route, label)).toBe(false);
    expect(crossing.some((route) => route.length > 2)).toBe(true);
  });

  it('warns once when a route is left on a label', () => {
    const g = graph(
      [
        leaf('top', { row: 1, column: 2 }),
        leaf('left', { row: 2, column: 1 }),
        leaf('right', { row: 2, column: 3 }),
        leaf('bottom', { row: 3, column: 2 }),
      ],
      [
        edge('across', 'left', 'right', { label: { width: 60, height: 20 } }),
        edge('down', 'top', 'bottom'),
      ]
    );
    expect(lay(g).warnings).toEqual([]);
    // Each search may do enough to find the straight routes, and too little to find a way round.
    const { model, warnings } = lay(g, {}, { ...LIMITS, search: 20 });
    expect(warnings).toEqual(['GRID_ROUTE_THROUGH_LABEL']);
    expect(issues(g, model)).toEqual([]);
    expect(through(points(model, 'down'), labelRect(g, model, 'across'))).toBe(true);
  });

  it('routes around a label 400 px wide, every route still at its own two boxes', () => {
    const g = crossed(400);
    const { model } = lay(g);
    expect(issues(g, model)).toEqual([]);
    const label = labelRect(g, model, 'labelled');
    for (let i = 0; i < 5; i++) {
      const route = points(model, `v-${i}`);
      expect(through(route, label), `v-${i}`).toBe(false);
      expect(through(route, rect(model, `top-${i}`)), `v-${i}`).toBe(false);
      expect(through(route, rect(model, `bottom-${i}`)), `v-${i}`).toBe(false);
    }
  });

  it('gives the same routes and labels on every run', () => {
    const one = lay(crossed(180)).model;
    const other = lay(crossed(180)).model;
    expect([...other.edges]).toEqual([...one.edges]);
  });
});
