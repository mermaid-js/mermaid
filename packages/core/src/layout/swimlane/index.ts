// `@mermaid-js/core/layout/swimlane` (D533, R-LAYOUT-8): the `swimlane` engine at its own subpath,
// never re-exported from `@mermaid-js/core/layout`, so `mermaid` loads it lazily and it stays out
// of the core budget's closure (R-PERF-8).
import type { LayoutContext, LayoutEngine, LayoutGraph, LayoutModel } from '../types.ts';
import { swimlaneLayout } from './swimlane.ts';

/**
 * Lanes (D531, D535): each top-level group is a lane, and nodes outside every group share a
 * default lane, `__swimlane_default__`. Nested groups are boxes inside their lane. Lanes run along
 * the diagram's direction and each reserves its title band inside its box: on top for TB/BT, on
 * the left for LR/RL (D536). Ported from v12's swimlane engine (D532). Spacing comes from
 * `graph.spacing`; the tuning from `ctx.config.swimlane`. Edges are routed at right angles
 * (`stepped`) by v12's orthogonal router and post-processing passes; a self-loop is a loop off
 * one side of its node, through its label. `availableWidth`, `minLen`, `grid` and groups' own
 * `direction` are not used; the model's direction is the graph's.
 */
export const swimlane: LayoutEngine = (graph, ctx) =>
  swimlaneLayout(graph, ctx?.config?.swimlane, undefined, ctx?.maxLayoutWork);

/**
 * The engine with each node's layer given (#1426 prototype, not for merge): the layers replace
 * phase 2's layering, so a diagram whose columns mean something (an event model's frames in
 * time order) keeps them. A node left out goes one layer past its predecessors.
 */
export const swimlaneInLayers = (
  graph: LayoutGraph,
  layers: Readonly<Record<string, number>>,
  ctx?: LayoutContext
): LayoutModel => swimlaneLayout(graph, ctx?.config?.swimlane, layers, ctx?.maxLayoutWork);

/** The engine as the registry's loader reads a module (`layout`). */
export { swimlane as layout };
