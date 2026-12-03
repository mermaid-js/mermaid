// `@mermaid-js/core/layout/grid` (D871): the `grid` engine's subpath, never re-exported from
// `@mermaid-js/core/layout`, so `mermaid` loads it lazily and it stays out of the core budget's
// closure (R-PERF-8). It holds the reading of placements today; the engine itself follows.
export { GRID_CONFIG_KEYS, resolvePlacements } from './placements.ts';
export type { GridPlacement, PlacementWarn } from './placements.ts';
