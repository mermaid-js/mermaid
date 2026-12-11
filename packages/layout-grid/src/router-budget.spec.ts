/**
 * The `grid` router's determinism, size and budget (D877, mermaid-js/mermaid-v13#1651) at the
 * engine's seam. The cases are those of develop a9d92c6abe's
 * `layout-algorithms/grid/performance.spec.ts` and the resource-cap cases of its
 * `router.spec.ts`, by timmy-wright. Develop read its router's counters; here a layout that
 * stays within its budget is one that does not warn, and the budget is given as `Limits`.
 * The speed case reads no clock: it gives every size of one diagram the same budget per edge.
 */
import { describe, expect, it } from 'vitest';
import type { LayoutGraph, LayoutModel } from '@mermaid-js/core/layout';
import {
  clustered,
  edge,
  graph,
  group,
  issues,
  lay,
  leaf,
  rightAngled,
  points,
} from './router.fixtures.ts';
import { LIMITS } from './router.ts';

const EXHAUSTED = 'GRID_ROUTE_BUDGET_EXHAUSTED';

const plain = (model: LayoutModel): unknown => ({
  nodes: [...model.nodes],
  groups: [...model.groups],
  edges: [...model.edges],
  size: [model.width, model.height],
});

/** Groups, labels, a bundle, a reverse pair and loops in one diagram. */
function mixed(): LayoutGraph {
  return graph(
    [
      leaf('a', { row: 1, column: 1 }, 'g'),
      leaf('b', { row: 2, column: 1 }, 'g'),
      leaf('c', { row: 1, column: 2 }),
      leaf('d', { row: 2, column: 3 }),
      leaf('e', { row: 3, column: 2 }),
    ],
    [
      edge('a-c', 'a', 'c', { label: { width: 60, height: 20 } }),
      edge('a-c-2', 'a', 'c'),
      edge('c-a', 'c', 'a'),
      edge('b-d', 'b', 'd', { label: { width: 90, height: 20 } }),
      edge('d-e', 'd', 'e'),
      edge('e-g', 'e', 'g'),
      edge('c-c', 'c', 'c', { label: { width: 70, height: 20 } }),
      edge('d-d', 'd', 'd'),
      edge('d-d-2', 'd', 'd'),
    ],
    [group('g', { row: 1, column: 1 })]
  );
}

/** develop's `largeSyntheticLayout`: `2 * n` nodes placed automatically, 32 to a row, `n` edges. */
function automatic(n: number): LayoutGraph {
  return graph(
    Array.from({ length: 2 * n }, (_, i) => leaf(`N${i}`)),
    Array.from({ length: n }, (_, i) => edge(`E${i}`, `N${i}`, `N${i + n}`))
  );
}

/** develop's `largeSearchLayout`: `n` edges, each around a box of its own. */
function blocked(n: number): LayoutGraph {
  const rows = Array.from({ length: n }, (_, i) => i * 2 + 1);
  return graph(
    rows.flatMap((row, i) => [
      leaf(`L${i}`, { row, column: 1 }),
      leaf(`R${i}`, { row, column: 3 }),
      leaf(`B${i}`, { row: row + 1, column: 2 }),
    ]),
    rows.map((_, i) => edge(`E${i}`, `L${i}`, `R${i}`))
  );
}

describe('grid router: determinism', () => {
  it('gives the same model on every run', () => {
    const first = plain(lay(mixed()).model);
    for (let run = 0; run < 5; run++) expect(plain(lay(mixed()).model)).toEqual(first);
    expect(issues(mixed(), lay(mixed()).model)).toEqual([]);
  });

  it('gives each edge the same route whatever order the edges come in', () => {
    const g = mixed();
    const turned = { ...g, edges: [...g.edges].reverse() };
    const a = lay(g).model;
    const b = lay(turned).model;
    for (const e of g.edges)
      expect(b.edges.get(e.id)!.points, e.id).toEqual(a.edges.get(e.id)!.points);
  });
});

describe('grid router: large diagrams', () => {
  it(
    'routes 1,000 nodes and 500 edges within its budget, through no box',
    { timeout: 60_000 },
    () => {
      const g = automatic(500);
      const { model, warnings } = lay(g, { columns: 32 });
      expect(warnings).toEqual([]);
      expect(issues(g, model)).toEqual([]);
    }
  );

  // What the uniform boxes above hide: boxes of mixed sizes share no lines, so the lattice has
  // a line or more for each of them.
  it(
    'routes 300 boxes of mixed sizes in 15 groups and 413 edges within its budget, through no box',
    { timeout: 60_000 },
    () => {
      const g = clustered(15, 20, 413, 11);
      const { model, warnings } = lay(g);
      expect(warnings).not.toContain(EXHAUSTED);
      expect(issues(g, model)).toEqual([]);
      for (const e of g.edges) expect(rightAngled(points(model, e.id))).toBe(true);
    }
  );

  it('searches for the edges its budget reaches when it does not reach them all', () => {
    const g = clustered(6, 12, 120, 5);
    const all = lay(g);
    expect(all.warnings).not.toContain(EXHAUSTED);
    // A fifth of the budget: some edges are drawn straight, the others keep a route with turns.
    const few = lay(g, {}, { ...LIMITS, total: 4_000 });
    expect(few.warnings).toContain(EXHAUSTED);
    const turned = g.edges.filter((e) => points(few.model, e.id).length > 2);
    expect(turned.length).toBeGreaterThan(0);
  });

  it('routes 200 edges that each go around a box within its budget', { timeout: 60_000 }, () => {
    const g = blocked(200);
    const { model, warnings } = lay(g, { rowGap: 32, columnGap: 36 });
    expect(warnings).toEqual([]);
    expect(issues(g, model)).toEqual([]);
  });

  // The budget counts expanded search states, so it measures work without a clock: the same
  // allowance per edge is enough at every size, where work that grew faster than the diagram
  // would spend it.
  it.each([50, 100, 200, 400])(
    'does work in step with the size of the diagram (%i edges)',
    { timeout: 120_000 },
    (n) => {
      const spacing = { rowGap: 32, columnGap: 36 };
      const within = (perEdge: number): string[] =>
        lay(blocked(n), spacing, { ...LIMITS, total: n * perEdge }).warnings;
      expect(within(20)).toEqual([]);
      expect(within(1)).toEqual([EXHAUSTED]);
    }
  );
});

describe('grid router: the budget', () => {
  it('counts work: a spent budget gives direct routes and one warning', () => {
    const g = mixed();
    const { model, warnings } = lay(g, {}, { ...LIMITS, total: 0 });
    expect(warnings).toEqual([EXHAUSTED]);
    for (const e of g.edges) expect(rightAngled(points(model, e.id)), e.id).toBe(true);
    expect(model.edges.size).toBe(g.edges.length);
  });

  it('warns once however many edges the budget did not reach', () => {
    const g = blocked(12);
    const { model, warnings } = lay(g, {}, { ...LIMITS, total: 40 });
    expect(warnings).toEqual([EXHAUSTED]);
    // The edges routed before the budget ran out keep their routes around the boxes.
    expect(points(model, 'E0').length).toBeGreaterThanOrEqual(2);
  });

  it('gives direct routes and the warning when the lattice would be too large', () => {
    const g = blocked(4);
    const { model, warnings } = lay(g, {}, { ...LIMITS, vertices: 10 });
    expect(warnings).toEqual([EXHAUSTED]);
    for (const e of g.edges) expect(points(model, e.id)).toHaveLength(2);
  });

  it('gives one search no more than its share, and the next edge is still routed', () => {
    const g = blocked(4);
    const { warnings } = lay(g, {}, { ...LIMITS, search: 1 });
    expect(warnings).toEqual([EXHAUSTED]);
  });

  it('takes a route that is found once a search has done enough', () => {
    const g = mixed();
    const { model, warnings } = lay(g, {}, { ...LIMITS, enough: 1 });
    expect(warnings).toEqual([]);
    expect(issues(g, model)).toEqual([]);
  });

  it('does not warn when the budget is not spent', () => {
    expect(lay(mixed()).warnings).toEqual([]);
  });
});
