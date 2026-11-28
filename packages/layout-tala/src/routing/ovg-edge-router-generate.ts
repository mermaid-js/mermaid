// Ported from d2 d2layouts/d2talalayout/internal/routing/ovg_edge_router.go (d2 411e9ce52): a
// flavor's routing of all its edges (`generateRoutes`), the straight line between close nodes
// (`quickRoute`) and the straight-line fallback (`routeLine`). See ovg-edge-router.ts.

import { isDiagonal } from '../geo/orientation-methods.ts';
import type { Orientation } from '../geo/orientation.ts';
import type { Point } from '../geo/point.ts';
import { euclideanDistance } from '../geo/route.ts';
import { boxIntersections } from '../geo/intersections.ts';
import { newSegment } from '../geo/segment.ts';
import { InvariantError } from '../invariant/errors.ts';
import { INVALID_CANDIDATE } from '../layoutgraph/errors.ts';
import { hasTableColumn } from '../layoutgraph/edge-arrows.ts';
import { newEdge } from '../layoutgraph/edge.ts';
import type { Edge } from '../layoutgraph/edge.ts';
import { MIN_ROUTE_NODE_CLEARANCE } from '../layoutgraph/geometry-policy.ts';
import { distanceTo } from '../layoutgraph/node-geometry.ts';
import { edgeDebugId, MIN_ARROWHEAD_CLEARANCE } from '../layoutgraph/routing-access.ts';
import type { GenerateRouteResponse } from './coordinator-flavors.ts';
import { routeLineGuarded } from './coordinator-route-line.ts';
import { isRoutingResult } from './errors.ts';
import { search } from './ovg-edge-router-search.ts';
import type { FoundRoute } from './ovg-edge-router-search.ts';
import { addRoute } from './ovg-edge-router-routes.ts';
import type { OVGEdgeRouter } from './ovg-edge-router.ts';
import { newOVGNode } from './ovg-node.ts';
import type { OVGNode } from './ovg-node.ts';
import { createSegmentEndpoints } from './route.ts';
import { RouteStageWorkLimitError } from './route-stage-guard.ts';
import { slingshot } from './slingshot.ts';

/** A copy of a route's edge on its turn points, as the quick route scores it against. */
function routeAsEdge(route: { gEdge: Edge }, points: Point[]): Edge {
  const g = route.gEdge;
  const edge = newEdge(g.from, g.to);
  edge.points = points;
  edge.reversedForLayout = g.reversedForLayout;
  if (g.style.strokeWidth !== undefined) edge.style.strokeWidth = g.style.strokeWidth;
  edge.sourceArrowhead = g.sourceArrowhead;
  edge.targetArrowhead = g.targetArrowhead;
  edge.sourceArrowheadLabel = g.sourceArrowheadLabel;
  edge.targetArrowheadLabel = g.targetArrowheadLabel;
  edge.label = g.label;
  return edge;
}

/**
 * Go's `quickRoute`: two close nodes that face each other are joined by the best straight line
 * between their facing ports; a search would take a roundabout path that blocks others.
 * `undefined` when the nodes do not qualify or no line is allowed.
 */
export function quickRoute(
  router: OVGEdgeRouter,
  gEdge: Edge,
  overlap: boolean,
  fromOrientation: Orientation
): FoundRoute | undefined {
  const gSource = gEdge.from;
  const gTarget = gEdge.to;
  // A column-bound edge must use its row, even with another port across.
  if (hasTableColumn(gEdge) || overlap || isDiagonal(fromOrientation)) return undefined;
  const distance = distanceTo(gSource, gTarget, true);
  if (distance >= 2 * (MIN_ROUTE_NODE_CLEARANCE + 1) || !(distance > MIN_ARROWHEAD_CLEARANCE)) {
    return undefined;
  }
  const edges: Edge[] = [];
  for (const route of router.routes) {
    router.work.add(route.ovgNodes.length + 1);
    edges.push(routeAsEdge(route, createSegmentEndpoints(route)));
  }
  let line;
  try {
    line = routeLineGuarded(router.graph, gEdge, edges, undefined, router.work);
  } catch (error) {
    // Any error but a cancellation (which the port has none of) leaves the search to it.
    if (isRoutingResult(error)) return undefined;
    throw error;
  }
  if (line === INVALID_CANDIDATE || typeof line === 'string') return undefined;
  const source = router.ovg.centers.get(gSource) as OVGNode;
  const target = router.ovg.centers.get(gTarget) as OVGNode;
  return {
    nodes: [source, newOVGNode(line.fromPort), newOVGNode(line.toPort), target],
    distance: line.cost,
  };
}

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
  if (line === INVALID_CANDIDATE || typeof line === 'string') return centerLine(router, edge);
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
