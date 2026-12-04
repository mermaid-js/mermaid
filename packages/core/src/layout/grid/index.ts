// `@mermaid-js/core/layout/grid` (D879): the `grid` engine at its own subpath, never re-exported
// from `@mermaid-js/core/layout`, so `mermaid` loads it lazily and it stays out of the core
// budget's closure (R-PERF-8).
import type { LayoutEngine } from '../types.ts';
import { layoutGrid } from './grid.ts';

/**
 * Row and column placement (D879), v12's `layout: grid`: each node and group sits in the cell its
 * placement names (`LayoutPlacement`, or `ctx.config.grid.placements`), or in the next free one;
 * tracks are collapsed; each group is a grid of its own; siblings that name one cell stack in it.
 * Settings and their v12 defaults come from `ctx.config.grid`; warnings go to `ctx.warn`; a bad
 * coordinate or conflicting alignments in one cell throw a `MermaidError`. `direction` does not
 * turn the grid, and `spacing`, `routing`, `availableWidth`, `grid` (the cell grid), `align`,
 * edge `sides`, `ports` and `border`, node `pin` and group `algorithm` are not read. Routes are
 * at right angles and run around every node, every group that holds neither end and every group
 * title (D877); where no route exists the engine throws `GRID_ROUTE_NOT_FOUND`, when the
 * routing budget is spent it warns `GRID_ROUTE_BUDGET_EXHAUSTED`, and when a route is left on
 * another edge's label it warns `GRID_ROUTE_THROUGH_LABEL`. Deterministic.
 */
export const grid: LayoutEngine = (graph, ctx) => layoutGrid(graph, ctx);

/** The engine as the registry's loader reads a module (`layout`). */
export { grid as layout };

export { GRID_CONFIG_KEYS, resolvePlacements } from './placements.ts';
export type { GridPlacement, PlacementWarn } from './placements.ts';
