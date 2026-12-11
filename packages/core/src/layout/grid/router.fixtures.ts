/**
 * What the router's specs share (D877, mermaid-js/mermaid-v13#1651): builders for a
 * `LayoutGraph` on the grid, a run at the engine's seam, and readings of a `LayoutModel`'s
 * routes. The readings stand in for the helpers of develop a9d92c6abe's
 * `layout-algorithms/grid/router.spec.ts` (`normalizePolyline`,
 * `longestSharedNonterminalSubpath`, `invalidRoutingIssues`).
 */
import type { ResolvedConfig } from '../../config/resolve.ts';
import type {
  LayoutEdge,
  LayoutGraph,
  LayoutGroup,
  LayoutModel,
  LayoutNode,
  LayoutPlacement,
  Size,
} from '../types.ts';
import { boxCrossings, validateLayout } from '../validate.ts';
import { layoutGrid } from './grid.ts';
import type { Rect } from './edges.ts';
import { LIMITS, type Limits } from './router.ts';

/** A node 80 by 40, develop's usual leaf, in the cell `at` names. */
export const leaf = (
  id: string,
  at?: LayoutPlacement,
  parent?: string,
  size: Size = { width: 80, height: 40 }
): LayoutNode => ({
  id,
  ...size,
  ...(at ? { placement: at } : {}),
  ...(parent ? { parent } : {}),
});

/** A group with a title 40 by 16 and the engine's own padding. */
export const group = (id: string, at?: LayoutPlacement, parent?: string): LayoutGroup => ({
  id,
  padding: { top: 0, right: 0, bottom: 0, left: 0 },
  title: { width: 40, height: 16 },
  ...(at ? { placement: at } : {}),
  ...(parent ? { parent } : {}),
});

export const edge = (
  id: string,
  source: string,
  target: string,
  extra: Partial<LayoutEdge> = {}
): LayoutEdge => ({ id, source, target, minLen: 1, ...extra });

export function graph(
  nodes: LayoutNode[],
  edges: LayoutEdge[],
  groups: LayoutGroup[] = []
): LayoutGraph {
  return { direction: 'TB', nodes, edges, groups, spacing: { node: 10, rank: 10, edge: 10 } };
}

/**
 * A diagram as flowcharts have them: `groups` titled groups of `each` boxes, every box of its
 * own size, and `edges` edges, three in four inside one group, one in five labelled. The numbers
 * come from `seed` by a fixed rule, so the graph is the same on every run.
 */
export function clustered(groups: number, each: number, edges: number, seed: number): LayoutGraph {
  let state = seed;
  // A linear congruential generator (Numerical Recipes), for this graph only.
  const next = (below: number): number => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return Math.floor((state / 4294967296) * below);
  };
  const nodes: LayoutNode[] = [];
  for (let g = 0; g < groups; g++) {
    for (let k = 0; k < each; k++)
      nodes.push(
        leaf(`n${g}-${k}`, undefined, `g${g}`, { width: 60 + next(100), height: 30 + next(40) })
      );
  }
  const list = Array.from({ length: edges }, (_, e) => {
    const from = next(groups);
    const to = next(4) < 3 ? from : next(groups);
    const label = next(5) === 0 ? { label: { width: 30 + next(50), height: 16 } } : {};
    return edge(`e${e}`, `n${from}-${next(each)}`, `n${to}-${next(each)}`, label);
  });
  return graph(
    nodes,
    list,
    Array.from({ length: groups }, (_, g) => group(`g${g}`))
  );
}

export interface Run {
  model: LayoutModel;
  /** The codes of the warnings the engine gave. */
  warnings: string[];
}

/** One layout, with the `grid` config section and the router's limits a case gives. */
export function lay(
  g: LayoutGraph,
  section: Record<string, unknown> = {},
  limits: Limits = LIMITS
): Run {
  const warnings: string[] = [];
  const config = { grid: section } as unknown as ResolvedConfig;
  const model = layoutGrid(
    g,
    {
      config,
      warn: (w) => {
        warnings.push(w.code);
      },
    },
    limits
  );
  return { model, warnings };
}

/** Every finding of the layout invariants and of the routes-through-boxes check. */
export const issues = (g: LayoutGraph, model: LayoutModel): string[] => [
  ...validateLayout(g, model),
  ...boxCrossings(g, model),
];

/** A node's or a group's box by its sides. */
export function rect(model: LayoutModel, id: string): Rect {
  const b = model.nodes.get(id) ?? model.groups.get(id)!;
  return {
    x0: b.x - b.width / 2,
    y0: b.y - b.height / 2,
    x1: b.x + b.width / 2,
    y1: b.y + b.height / 2,
  };
}

export type Xy = readonly [x: number, y: number];

/** A route's points. */
export const points = (model: LayoutModel, id: string): Xy[] =>
  model.edges.get(id)!.points.map((p) => [p.x, p.y] as const);

/** A route's runs, each as its two ends. */
export const runs = (route: readonly Xy[]): [Xy, Xy][] =>
  route.slice(1).map((p, i) => [route[i]!, p]);

/** How many times a route turns. */
export const bends = (route: readonly Xy[]): number => {
  const upright = runs(route).map(([a, b]) => a[0] === b[0]);
  return upright.filter((u, i) => i > 0 && u !== upright[i - 1]).length;
};

/** Whether every run of a route is level or upright. */
export const rightAngled = (route: readonly Xy[]): boolean =>
  runs(route).every(([a, b]) => a[0] === b[0] || a[1] === b[1]);

/** The length two runs share when they lie on one line, and how far apart their lines are. */
function along(a: [Xy, Xy], b: [Xy, Xy]): { shared: number; apart: number } | undefined {
  const upright = a[0][0] === a[1][0];
  if (upright !== (b[0][0] === b[1][0])) return undefined;
  const [u, v] = upright ? [1, 0] : [0, 1];
  const lo = Math.max(Math.min(a[0][u]!, a[1][u]!), Math.min(b[0][u]!, b[1][u]!));
  const hi = Math.min(Math.max(a[0][u]!, a[1][u]!), Math.max(b[0][u]!, b[1][u]!));
  return { shared: hi - lo, apart: Math.abs(a[0][v]! - b[0][v]!) };
}

/**
 * The longest stretch two routes run along each other closer than `within`, their first and
 * last runs left out unless `ends` is set.
 */
export function together(a: readonly Xy[], b: readonly Xy[], within = 0.5, ends = false): number {
  const inner = (r: readonly Xy[]): [Xy, Xy][] => (ends ? runs(r) : runs(r).slice(1, -1));
  let longest = 0;
  for (const p of inner(a)) {
    for (const q of inner(b)) {
      const s = along(p, q);
      if (s && s.apart < within) longest = Math.max(longest, s.shared);
    }
  }
  return longest;
}

/** The box of an edge's middle label where the layout put it. */
export function labelRect(g: LayoutGraph, model: LayoutModel, id: string): Rect {
  const at = model.edges.get(id)!.label!;
  const size = g.edges.find((e) => e.id === id)!.label!;
  return {
    x0: at.x - size.width / 2,
    y0: at.y - size.height / 2,
    x1: at.x + size.width / 2,
    y1: at.y + size.height / 2,
  };
}

/** Whether a route runs through the inside of `r`. */
export const through = (route: readonly Xy[], r: Rect): boolean =>
  runs(route).some(
    ([a, b]) =>
      Math.max(a[0], b[0]) > r.x0 &&
      Math.min(a[0], b[0]) < r.x1 &&
      Math.max(a[1], b[1]) > r.y0 &&
      Math.min(a[1], b[1]) < r.y1
  );
