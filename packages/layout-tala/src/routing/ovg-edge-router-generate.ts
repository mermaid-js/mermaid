// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/routing/ovg_edge_router.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/routing/ovg_edge_router.go (d2 411e9ce52): a
// flavor's routing of all its edges (`generateRoutes`) and the straight-line fallback
// (`routeLine`). The quick route is in ovg-edge-router-quick.ts. See ovg-edge-router.ts.

import type { Point } from '../geo/point.ts';
import { euclideanDistance } from '../geo/route.ts';
import { boxIntersections } from '../geo/intersections.ts';
import { newSegment } from '../geo/segment.ts';
import { InvariantError } from '../invariant/errors.ts';
import { INVALID_CANDIDATE } from '../layoutgraph/errors.ts';
import type { Edge } from '../layoutgraph/edge.ts';
import { edgeDebugId } from '../layoutgraph/routing-access.ts';
import type { GenerateRouteResponse } from './coordinator-flavors.ts';
import { routeLineGuarded } from './coordinator-route-line.ts';
import { isRoutingResult } from './errors.ts';
import { search } from './ovg-edge-router-search.ts';
import type { FoundRoute } from './ovg-edge-router-search.ts';
import { addRoute } from './ovg-edge-router-routes.ts';
import type { OVGEdgeRouter } from './ovg-edge-router.ts';
import { newOVGNode } from './ovg-node.ts';
import type { OVGNode } from './ovg-node.ts';
import { RouteStageWorkLimitError } from './route-stage-guard.ts';
import { slingshot } from './slingshot.ts';

/** Where the segment between the centers leaves the box of `edge.from`, then enters `edge.to`. */
function centerLine(router: OVGEdgeRouter, edge: Edge): FoundRoute {
  const fromCenter = router.ovg.centers.get(edge.from) as OVGNode;
  const toCenter = router.ovg.centers.get(edge.to) as OVGNode;
  const segment = newSegment(fromCenter.point, toCenter.point);
  let fromPort: Point | undefined = boxIntersections(edge.from, segment)[0];
  if (fromPort !== undefined) segment.start = fromPort;
  let toPort: Point | undefined = boxIntersections(edge.to, segment)[0];
  // These only happen when the nodes overlap: it looks bad either way, so it just works.
  fromPort ??= fromCenter.point;
  toPort ??= toCenter.point;
  const { x: x1, y: y1 } = fromCenter.point;
  const { x: x2, y: y2 } = toCenter.point;
  return {
    nodes: [fromCenter, newOVGNode(fromPort), newOVGNode(toPort), toCenter],
    distance: euclideanDistance(x1, y1, x2, y2),
  };
}

/**
 * Go's `(*ovgEdgeRouter).routeLine`: the best straight line against the routes so far, or
 * where no line is allowed, the segment between the centers clipped to the boxes.
 */
export function routerRouteLine(router: OVGEdgeRouter, edge: Edge): FoundRoute {
  const line = routeLineGuarded(router.graph, edge, router.routedEdges, router.routes, router.work);
  if (line === INVALID_CANDIDATE) return centerLine(router, edge);
  const { ovg } = router;
  return {
    nodes: [
      ovg.centers.get(edge.from) as OVGNode,
      ovg.occupiedPoints.get(line.fromPort) as OVGNode,
      ovg.occupiedPoints.get(line.toPort) as OVGNode,
      ovg.centers.get(edge.to) as OVGNode,
    ],
    distance: line.cost,
  };
}

/** The route of one edge: slingshot, then the search, then the straight-line fallback. */
function routeEdge(router: OVGEdgeRouter, edge: Edge, straightLineFallback: boolean): FoundRoute {
  let found: FoundRoute;
  try {
    found = slingshot(router, edge);
  } catch (error) {
    if (!straightLineFallback || error instanceof RouteStageWorkLimitError) throw error;
    if (!isRoutingResult(error)) throw error;
    found = routerRouteLine(router, edge);
  }
  if (found.nodes.length > 1) return found;
  try {
    found = search(router, edge);
  } catch (error) {
    if (error instanceof RouteStageWorkLimitError || !isRoutingResult(error)) throw error;
    if (!straightLineFallback) throw error;
    found = routerRouteLine(router, edge);
  }
  if (found.nodes.length <= 1) {
    throw new InvariantError(`Route '${edgeDebugId(edge)}' has size ${found.nodes.length}`);
  }
  return found;
}

function routeAll(router: OVGEdgeRouter, straightLineFallback: boolean): number {
  let totalDistance = 0.0;
  for (const edge of router.edges) {
    router.work.step();
    const { nodes, distance } = routeEdge(router, edge, straightLineFallback);
    totalDistance += distance;
    addRoute(router, {
      gEdge: edge,
      ovgNodes: nodes,
      fromPort: { ...(nodes[1] as OVGNode).point },
      toPort: { ...(nodes[nodes.length - 2] as OVGNode).point },
    });
  }
  return totalDistance;
}

/**
 * Go's `generateRoutes`: routes every edge of the flavor, in order, into the router's routes.
 * An error ends the flavor and is the response's; the guard is finished either way, and a
 * failure to finish is the response's error too.
 */
export function generateRoutes(
  router: OVGEdgeRouter,
  straightLineFallback: boolean
): GenerateRouteResponse {
  const response: GenerateRouteResponse = {
    routes: undefined,
    distance: 0,
    err: undefined,
    flavor: router.flavor,
    work: router.work,
  };
  try {
    const distance = routeAll(router, straightLineFallback);
    response.routes = router.routes;
    response.distance = distance;
  } catch (error) {
    if (!isRoutingResult(error)) throw error;
    response.err = error;
  }
  try {
    router.work.finish();
  } catch (error) {
    if (!isRoutingResult(error)) throw error;
    response.err = error;
    response.routes = undefined;
  }
  return response;
}
