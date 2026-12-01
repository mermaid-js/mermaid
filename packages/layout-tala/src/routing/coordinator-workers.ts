// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/routing/coordinator.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/routing/coordinator.go (d2 411e9ce52): the
// flavor workers and their responses (`routeWorkerPanic`, `runRouteFlavorWorker`,
// `generateRouteFlavorResponses`, `generateRouteFlavorResponsesWith`,
// `collectRouteFlavorResponses`, `successfulRouteFlavorResponses`), with `startRouteFlavors` of
// flavors_nosched.go.
//
// Go runs the workers in goroutines and collects their results from a channel; a build with
// `scheduler.none`, which the oracle uses, runs them one after another in the declared order.
// The port does that, so the collector's sort by index and its drain are gone.
//
// After a worker that panics, Go under `scheduler.none` still runs every later worker to its
// end, on a live context: `startRouteFlavors` returns before the collector starts, and only
// the collector cancels. The port stops at the first worker that throws. Nothing a caller can
// see differs:
// - the error is the same, the panic of the lowest declared index (Go's collector sorts by
//   index before it looks for panics, and the port meets the workers in that order);
// - no route is selected either way;
// - routing draws no random numbers (`routing`, `loops` and `graphbounds` use no generator),
//   so no stream is left at another place;
// - the units the later workers would charge go to their own guards and to the stage's, which
//   end with the failed stage: `routeGraphWithWorkLimit` makes its guard on each call, and the
//   atomic stage restores the graph.

import { InvariantError } from '../invariant/errors.ts';
import { RenderWorkBudgetError } from '../limits/work.ts';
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
  workerPanic: { flavor: RouteGenerationFlavor; cause: unknown } | undefined;
}

function emptyResponse(flavor: RouteGenerationFlavor): GenerateRouteResponse {
  return { routes: undefined, distance: 0, err: undefined, flavor, work: undefined };
}

/**
 * Go's `runRouteFlavorWorker`: one worker's response. Whatever the worker throws is a panic in
 * Go (an error it returns is in its response) and is recorded, not rethrown. The flavor is the
 * router's, whatever the worker answers. `cause` is what was thrown: Go drops the payload, and
 * the port keeps it beside the error (never in its message) so that a bug stays debuggable.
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
  } catch (cause) {
    if (cause instanceof RenderWorkBudgetError) throw cause;
    return { index, response: emptyResponse(flavor), workerPanic: { flavor, cause } };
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
 * that names its flavor, and no later worker runs (see the file's header).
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
      const error = new InvariantError(
        `edge routing flavor ${result.workerPanic.flavor} violated an invariant`
      );
      error.cause = result.workerPanic.cause;
      throw error;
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
