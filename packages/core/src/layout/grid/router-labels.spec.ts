/**
 * Labels on the `grid` engine's routes (D877, mermaid-js/mermaid-v13#1651) at the engine's seam,
 * `LayoutGraph` → `LayoutModel`. The cases are those of develop a9d92c6abe's
 * `layout-algorithms/grid/edgeLabels.spec.ts`, `labelSpacing.spec.ts` and
 * `wide-label-crossings.ddlt.spec.ts` by timmy-wright. Develop ran most of them on hand-made
 * routes through `positionGridEdgeLabels`; here the engine makes the routes, so each case is a
 * diagram on the grid that brings the same situation about.
 */
import { describe, expect, it } from 'vitest';
import {
  edge,
  graph,
  issues,
  labelRect,
  lay,
  leaf,
  points,
  rect,
  through,
} from './router.fixtures.ts';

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

  it('places a loop label like any other where no side has room for a loop that carries it', () => {
    const g = graph(
      [
        leaf('above', { row: 1, column: 2 }),
        leaf('left', { row: 2, column: 1 }),
        leaf('hub', { row: 2, column: 2 }),
        leaf('right', { row: 2, column: 3 }),
        leaf('below', { row: 3, column: 2 }),
      ],
      [
        edge('in-top', 'above', 'hub'),
        edge('in-left', 'left', 'hub'),
        edge('out-right', 'hub', 'right'),
        edge('out-bottom', 'hub', 'below'),
        edge('loop', 'hub', 'hub', { label: { width: 190, height: 56 } }),
      ]
    );
    const { model } = lay(g, { rowGap: 32, columnGap: 48 });
    expect(issues(g, model)).toEqual([]);
    expect(model.edges.get('loop')!.label).toBeDefined();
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
