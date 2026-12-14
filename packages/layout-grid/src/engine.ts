// `@mermaid-js/layout-grid` engine entry: loaded lazily on first use by `index.ts`.
import type { LayoutEngine } from '@mermaid-js/core/layout';
import { layoutGrid } from './grid.ts';

/**
 * Row and column placement (D879, spec #1704), v12's `layout: grid`: each node and group sits in
 * the cell its placement names (`LayoutPlacement`, or `ctx.config.grid.placements`), or in the
 * next free one; tracks are collapsed; each group is a grid of its own; siblings that name one
 * cell stack in it. Settings and their v12 defaults come from `ctx.config.grid`; warnings go to
 * `ctx.warn`; a bad coordinate or conflicting alignments in one cell throw a `MermaidError`.
 * `direction` does not turn the grid, and `spacing`, `routing`, `availableWidth`, `grid` (the
 * cell grid), `align`, edge `sides`, `ports` and `border`, node `pin` and group `algorithm` are
 * not read. Routes are at right angles and run around every node, every group that holds neither
 * end and every group title (D877); where no route exists the engine throws
 * `GRID_ROUTE_NOT_FOUND`, when the routing budget is spent it warns
 * `GRID_ROUTE_BUDGET_EXHAUSTED`, and when a route is left on another edge's label it warns
 * `GRID_ROUTE_THROUGH_LABEL`. Deterministic.
 */
export const grid: LayoutEngine = (graph, ctx) => layoutGrid(graph, ctx);
