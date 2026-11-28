// Ported from d2 d2layouts/d2talalayout/internal/routing/coordinator.go (d2 411e9ce52): the
// route flavors (`RouteGenerationFlavor`) and what a flavor router answers
// (`GenerateRouteResponse`). Running the flavors is in coordinator-workers.ts, choosing among
// them in coordinator-route-edges.ts (#1476).

import type { Route } from './route.ts';
import type { RouteSearchWorkGuard } from './route-search-guard.ts';

/** Go's `RouteGenerationFlavor`: the order a router routes its edges in. */
export type RouteGenerationFlavor =
  | 'ShortestToLongest'
  | 'LongestToShortest'
  | 'Default'
  | 'TopDownLeftRight';

export const SHORTEST_TO_LONGEST: RouteGenerationFlavor = 'ShortestToLongest';
export const LONGEST_TO_SHORTEST: RouteGenerationFlavor = 'LongestToShortest';
export const DEFAULT_FLAVOR: RouteGenerationFlavor = 'Default';
export const TOP_DOWN_LEFT_RIGHT: RouteGenerationFlavor = 'TopDownLeftRight';

/**
 * Go's `GenerateRouteResponse`: a flavor's routes (the existing ones first) and their total
 * distance, or the error that stopped it. `work` is the flavor's guard.
 */
export interface GenerateRouteResponse {
  routes: Route[] | undefined;
  distance: number;
  err: Error | undefined;
  flavor: RouteGenerationFlavor;
  work: RouteSearchWorkGuard | undefined;
}
