// Ported from d2 d2layouts/d2talalayout/internal/routing/coordinator.go (d2 411e9ce52): the
// flavor workers and their responses (`routeWorkerPanic`, `runRouteFlavorWorker`,
// `generateRouteFlavorResponses`, `generateRouteFlavorResponsesWith`,
// `collectRouteFlavorResponses`, `successfulRouteFlavorResponses`), with `startRouteFlavors` of
// flavors_nosched.go.
//
// Go runs the workers in goroutines and collects their results from a channel; a build with
// `scheduler.none`, which the oracle uses, runs them one after another in the declared order.
// The port does that, so the collector's sort by index and its drain are gone. Go cancels the
// sibling workers after a panic and returns only the panic's error; the port stops at the
// panic, since nothing a later worker does is kept.

import { InvariantError } from '../invariant/errors.ts';
import type { GenerateRouteResponse, RouteGenerationFlavor } from './coordinator-flavors.ts';
import { generateRoutes } from './ovg-edge-router-generate.ts';
import type { OVGEdgeRouter } from './ovg-edge-router.ts';
import { MAX_ROUTE_SEARCH_FLAVORS, RouteSearchWorkLimitError } from './route-search-guard.ts';
import { RouteStageWorkLimitError } from './route-stage-guard.ts';

/** Go's `routeFlavorWorker`: what a flavor router runs. */
export type RouteFlavorWorker = (
  router: OVGEdgeRouter,
  straightLineFallback: boolean
) => GenerateRouteResponse;

/** Go's `routeFlavorResult`. `workerPanic` is the flavor whose worker threw (Go: panicked). */
export interface RouteFlavorResult {
  index: number;
  response: GenerateRouteResponse;
  workerPanic: { flavor: RouteGenerationFlavor } | undefined;
}

function emptyResponse(flavor: RouteGenerationFlavor): GenerateRouteResponse {
  return { routes: undefined, distance: 0, err: undefined, flavor, work: undefined };
}

/**
 * Go's `runRouteFlavorWorker`: one worker's response. Whatever the worker throws is a panic in
 * Go (an error it returns is in its response) and is recorded, not rethrown. The flavor is the
 * router's, whatever the worker answers.
 */
export function runRouteFlavorWorker(
  index: number,
  router: OVGEdgeRouter,
  straightLineFallback: boolean,
  worker: RouteFlavorWorker
): RouteFlavorResult {
  const flavor = router.flavor;
  try {
    const response = worker(router, straightLineFallback);
    response.flavor = flavor;
    return { index, response, workerPanic: undefined };
  } catch {
    return { index, response: emptyResponse(flavor), workerPanic: { flavor } };
  }
}

/** Go's `generateRouteFlavorResponses`: every router's `generateRoutes`, in order. */
export function generateRouteFlavorResponses(
  routers: readonly OVGEdgeRouter[],
  straightLineFallback: boolean
): GenerateRouteResponse[] {
  return generateRouteFlavorResponsesWith(routers, straightLineFallback, generateRoutes);
}

/**
 * Go's `generateRouteFlavorResponsesWith` and `collectRouteFlavorResponses`: the responses in
 * the routers' order. A worker that throws ends the routing attempt with an invariant error
 * that names its flavor.
 */
export function generateRouteFlavorResponsesWith(
  routers: readonly OVGEdgeRouter[],
  straightLineFallback: boolean,
  worker: RouteFlavorWorker
): GenerateRouteResponse[] {
  if (routers.length > MAX_ROUTE_SEARCH_FLAVORS) {
    throw new RouteSearchWorkLimitError(
      `edge routing declared ${routers.length} flavors; limit ${MAX_ROUTE_SEARCH_FLAVORS}`,
      MAX_ROUTE_SEARCH_FLAVORS
    );
  }
  const responses: GenerateRouteResponse[] = [];
  for (const [index, router] of routers.entries()) {
    const result = runRouteFlavorWorker(index, router, straightLineFallback, worker);
    if (result.workerPanic !== undefined) {
      throw new InvariantError(
        `edge routing flavor ${result.workerPanic.flavor} violated an invariant`
      );
    }
    responses.push(result.response);
  }
  return responses;
}

/**
 * Go's `successfulRouteFlavorResponses`: the responses without an error, by flavor. A flavor
 * may fail while another succeeds, but not on the stage's budget: that error is thrown even
 * when a flavor finished. With no success, the first error is thrown.
 */
export function successfulRouteFlavorResponses(
  responses: readonly GenerateRouteResponse[]
): Map<RouteGenerationFlavor, GenerateRouteResponse> {
  const successful = new Map<RouteGenerationFlavor, GenerateRouteResponse>();
  let firstError: Error | undefined;
  for (const response of responses) {
    if (response.err !== undefined) {
      if (response.err instanceof RouteStageWorkLimitError) throw response.err;
      firstError ??= response.err;
      continue;
    }
    successful.set(response.flavor, response);
  }
  if (successful.size > 0) return successful;
  if (firstError !== undefined) throw firstError;
  throw new InvariantError('edge routing produced no flavor responses');
}
