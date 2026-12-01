// Mermaid's own code, under the MIT License: see the NOTICE file.

// TALA's `internal/routing`, as far as it is ported: the orthogonal visibility graph (#1474),
// route search (#1475), and coordination with the `EdgeRouting` stage (#1476). Post-processing
// (#1477) adds its files to this folder and its exports here; the package README says what it
// can rely on.

export { estimateRouteCostGuarded, routeIntersectsNodeGuarded } from './cluster-route-guard.ts';
export {
  directedEdgesCanOverlap,
  edgeCanOverlapEdges,
  isVerticalOrHorizontalOverlap,
} from './coordinator-edge-overlap.ts';
// Not reached by a render: for the reroute cases of the conformance harness only.
export {
  routeAdditionalEdgesWithLimits,
  routeAdditionalEdgesWithResourceLimits,
} from './coordinator-additional.ts';
export {
  applyRouteUpdates,
  finalizeSelectedRoutes,
  prepareSelectedRoutes,
  reorderSelectedRoutes,
} from './coordinator-finalize.ts';
export type { SelectedRouteUpdate } from './coordinator-finalize.ts';
export {
  DEFAULT_FLAVOR,
  LONGEST_TO_SHORTEST,
  SHORTEST_TO_LONGEST,
  TOP_DOWN_LEFT_RIGHT,
} from './coordinator-flavors.ts';
export type { GenerateRouteResponse, RouteGenerationFlavor } from './coordinator-flavors.ts';
export {
  hasSharpAngleToBorder,
  maxSideLength,
  routeLine,
  routeLineGuarded,
  unboundedRouteWork,
} from './coordinator-route-line.ts';
export type { RouteLine } from './coordinator-route-line.ts';
export { routeEdgesWithResourceGuards, routeFlavorsOf } from './coordinator-route-edges.ts';
export { routeInSShape, routeSentinelEdge } from './coordinator-sentinel.ts';
export {
  obscuresOpposingTreeCaptions,
  treeCaptionsClearNodes,
} from './coordinator-tree-captions.ts';
export type { TreeAnnotations } from './coordinator-tree-captions.ts';
export {
  generateRouteFlavorResponses,
  generateRouteFlavorResponsesWith,
  runRouteFlavorWorker,
  successfulRouteFlavorResponses,
} from './coordinator-workers.ts';
export type { RouteFlavorResult, RouteFlavorWorker } from './coordinator-workers.ts';
export { isNonSharedCrossing, nonParallelIntersection } from './cost.ts';
export { isRoutingResult, RoutingError } from './errors.ts';
export { segmentIntersectsBox } from './geometry.ts';
export { routeGraph, routeGraphWithWorkLimit } from './graph-stage.ts';
export type { GraphRouteOptions } from './graph-stage.ts';
export { makeLoopRoute } from './loop-router.ts';
export { newSharingOVGEdgeRouter, sortEdges } from './ovg-edge-router.ts';
export type { OVGEdgeRouter } from './ovg-edge-router.ts';
export { generateRoutes, routerRouteLine } from './ovg-edge-router-generate.ts';
export { quickRoute } from './ovg-edge-router-quick.ts';
export { search } from './ovg-edge-router-search.ts';
export type { FoundRoute } from './ovg-edge-router-search.ts';
export { addRoute, bestRoute, findOverlappingRoutes } from './ovg-edge-router-routes.ts';
export { PriorityQueue } from './priority-queue.ts';
export { canSwapEdgesGuarded, createSegmentEndpoints, isEntireColinear } from './route.ts';
export type { Route } from './route.ts';
export {
  fixedOverlapsForRoute,
  MAX_ROUTE_SEARCH_FLAVORS,
  MAX_ROUTE_SEARCH_WORK_UNITS,
  routeSearchHasFixedAncestor,
  routeSearchIsDescendantOf,
  RouteSearchWorkGuard,
  RouteSearchWorkLimitError,
} from './route-search-guard.ts';
export { releaseRouterScratch } from './route-search-scratch.ts';
export {
  captureRouteMutations,
  MAX_EDGE_ROUTING_STAGE_WORK_UNITS,
  MAX_ROUTE_STAGE_WORK_UNITS,
  restoreRouteMutations,
  RouteStageWorkLimitError,
  RouteWorkGuard,
  runAtomicRouteStage,
  runAtomicRouteStageAfterPreflight,
  runAtomicRouteStageWithGuard,
  runAtomicRouteStageWithValidatedGeometry,
  stableSortRouteValues,
  validateRouteStageGeometry,
} from './route-stage-guard.ts';
export { routeStageGraphBoundingBox } from './route-stage-guard-bounds.ts';
export { slingshot } from './slingshot.ts';
export { hasCompleteEdgeRoute } from './standalone-router.ts';
export {
  edgeCanOverlapEdgesGuarded,
  edgeHasDuplicateInGuarded,
  filterEdgeAncestorsGuarded,
  overlappingEdgesGuarded,
  portEdgesGuarded,
  positionedArrowheadLabelCostGuarded,
  sourceAndTargetClusterNodesGuarded,
} from './standalone-route-guard.ts';
export { idealTurnAxes } from './turns.ts';
export {
  buildOVGFromGraph,
  buildOVGFromGraphWithGuard,
  buildOVGFromGraphWithLimits,
} from './ovg-build.ts';
export { FloatSet, newOVG, PointMap } from './ovg.ts';
export type { OVG } from './ovg.ts';
export {
  newOVGCrossingIndex,
  newOVGRouterShared,
  newSharedOVGCrossingIndex,
  OVGCrossingIndex,
} from './ovg-crossing-index.ts';
export type { OVGRouterShared, RouteSearchBudget } from './ovg-crossing-index.ts';
export type { OVGEdge } from './ovg-edge.ts';
export { OVGEdgeSet } from './ovg-edge-set.ts';
export { isCenterPortOf, newOVGNode, sharesPortOwner } from './ovg-node.ts';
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
export { isDescendantOfWithRouteGuard, tunnelRangesBetweenGuarded } from './tunnel.ts';
export { treeEdgePath } from './tree-routes.ts';
export type { TreeEdgePath } from './tree-routes.ts';
export * from './tuning.ts';
export { chargeSkippedRouteWork } from './work.ts';
export type { WorkBudget } from './work.ts';
// The post-processing stages (#1477), under Go's names.
export { routingCrosshatch } from './coordinator-crosshatch.ts';
export { routingReorderDuplicates } from './coordinator-reorder-duplicates.ts';
export { routingStraightEdgesFallback } from './coordinator-straight-fallback.ts';
export { routingSimplifyEdgeRoutes } from './edge-simplify.ts';
export { routingNudgeEdgeChannels } from './nudge-channels-stage.ts';
export { routingBalanceEdgeSegments } from './postprocess.ts';
export { routingFixClusterEdgeBranching } from './postprocess-cluster-branching.ts';
export { routingShortcutEdgeRoutes } from './shortcut-routes.ts';
export { swapAllEdgePorts } from './swap-ports.ts';
export { routingTraceEdgesToShapeBorder } from './trace-stage.ts';
