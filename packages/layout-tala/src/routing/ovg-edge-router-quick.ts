// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/routing/ovg_edge_router.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/routing/ovg_edge_router.go (d2 411e9ce52):
// `quickRoute`, the straight line between close facing nodes that `search` tries first. See
// ovg-edge-router.ts.

import { isDiagonal } from '../geo/orientation-methods.ts';
import type { Orientation } from '../geo/orientation.ts';
import type { Point } from '../geo/point.ts';
import { hasTableColumn } from '../layoutgraph/edge-arrows.ts';
import { newEdge } from '../layoutgraph/edge.ts';
import type { Edge } from '../layoutgraph/edge.ts';
import {
  MIN_ARROWHEAD_CLEARANCE,
  MIN_ROUTE_NODE_CLEARANCE,
} from '../layoutgraph/geometry-policy.ts';
import { distanceTo } from '../layoutgraph/node-geometry.ts';
import { routeLineGuarded } from './coordinator-route-line.ts';
import { isRoutingResult } from './errors.ts';
import type { FoundRoute } from './ovg-edge-router-search.ts';
import type { OVGEdgeRouter } from './ovg-edge-router.ts';
import { newOVGNode } from './ovg-node.ts';
import type { OVGNode } from './ovg-node.ts';
import { createSegmentEndpoints } from './route.ts';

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
  // INVALID_CANDIDATE: no line is allowed.
  if (typeof line === 'string') return undefined;
  const source = router.ovg.centers.get(gSource) as OVGNode;
  const target = router.ovg.centers.get(gTarget) as OVGNode;
  return {
    nodes: [source, newOVGNode(line.fromPort), newOVGNode(line.toPort), target],
    distance: line.cost,
  };
}
