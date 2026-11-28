// TALA's `internal/routing`, as far as it is ported: the orthogonal visibility graph (#1474).
// Route search (#1475), coordination and self-loops (#1476) and post-processing (#1477) add
// their files to this folder and their exports here; the package README says what each can
// rely on.

export { segmentIntersectsBox } from './geometry.ts';
export {
  buildOVGFromGraph,
  buildOVGFromGraphWithGuard,
  buildOVGFromGraphWithLimits,
} from './ovg-build.ts';
export { FloatSet, newOVG, PointMap } from './ovg.ts';
export type { OVG } from './ovg.ts';
export {
  newOVGCrossingIndex,
  newSharedOVGCrossingIndex,
  OVGCrossingIndex,
} from './ovg-crossing-index.ts';
export type { OVGRouterShared, RouteSearchBudget } from './ovg-crossing-index.ts';
export type { OVGEdge } from './ovg-edge.ts';
export { OVGEdgeSet } from './ovg-edge-set.ts';
export { isCenterPortOf, sharesPortOwner } from './ovg-node.ts';
export type { OVGNode } from './ovg-node.ts';
export { deserializeOVG, serializeOVG } from './ovg-json.ts';
export type { SerializedOVG } from './ovg-json.ts';
export {
  defaultOVGBuildLimits,
  MAX_OVG_EDGES,
  MAX_OVG_INTERSECTION_CANDIDATES,
  MAX_OVG_NODES,
  MAX_OVG_WORK_UNITS,
  OVGBuildGuard,
  OVGResourceLimitError,
} from './ovg-resource.ts';
export type { OVGBuildLimits } from './ovg-resource.ts';
export { treeEdgePath } from './tree-routes.ts';
export type { TreeEdgePath } from './tree-routes.ts';
export * from './tuning.ts';
export { chargeSkippedRouteWork } from './work.ts';
export type { WorkBudget } from './work.ts';
