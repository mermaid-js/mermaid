// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/routing/slingshot.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/routing/slingshot.go (d2 411e9ce52): rule-based
// L and S routes between diagonal nodes, tried before the search (a gravity assist: the route
// launches from the source, turns round an anchor and lands on the target). This file holds
// `preferLaunchingVertically` and `slingshot`; the flight rules and route checkers are in
// slingshot-flight.ts, the L and S searches in slingshot-routes.ts.
//
//   ┌────────┐      2              A "vertical launch" starts vertically (route 1 here);
//   │   s    ├─────────┐           the anchor is the OVG node where the route turns (a).
//   └───┬────┘         │
//     1 │              ▼
//       │          ┌────────┐
//       a─────────►│   t    │
//                  └────────┘

import { isDiagonal } from '../geo/orientation-methods.ts';
import { Orientation } from '../geo/orientation.ts';
import { hasTableColumn, isBetweenTableColumns, isDirected } from '../layoutgraph/edge-arrows.ts';
import type { Edge } from '../layoutgraph/edge.ts';
import { compareEntityIds } from '../layoutgraph/id.ts';
import type { Node } from '../layoutgraph/node.ts';
import { adjacent, orientation } from '../layoutgraph/node-geometry.ts';
import type { FoundRoute } from './ovg-edge-router-search.ts';
import { findOverlappingRoutes } from './ovg-edge-router-routes.ts';
import type { OVGEdgeRouter } from './ovg-edge-router.ts';
import { newOVGEdge } from './ovg-edge.ts';
import { hasOpposingSegment } from './route-directions.ts';
import { RouteChecker } from './slingshot-flight.ts';
import type { RouteCheckers } from './slingshot-flight.ts';
import { findLShapedRoute, findSShapedRoute } from './slingshot-routes.ts';
import { edgeCanOverlapEdgesGuarded } from './standalone-route-guard.ts';

/** The orientations of the launch spaces: vertical source, vertical target, and horizontal. */
const LAUNCH_SPACES: ReadonlyMap<Orientation, readonly (readonly Orientation[])[]> = new Map([
  [
    Orientation.TopLeft,
    [
      [Orientation.BottomLeft, Orientation.Bottom],
      [Orientation.Left, Orientation.BottomLeft],
      [Orientation.TopRight, Orientation.Right],
      [Orientation.Top, Orientation.TopRight],
    ],
  ],
  [
    Orientation.TopRight,
    [
      [Orientation.BottomRight, Orientation.Bottom],
      [Orientation.Right, Orientation.BottomRight],
      [Orientation.TopLeft, Orientation.Left],
      [Orientation.Top, Orientation.TopLeft],
    ],
  ],
  [
    Orientation.BottomLeft,
    [
      [Orientation.TopLeft, Orientation.Top],
      [Orientation.Left, Orientation.TopLeft],
      [Orientation.BottomRight, Orientation.Right],
      [Orientation.Bottom, Orientation.BottomRight],
    ],
  ],
  [
    Orientation.BottomRight,
    [
      [Orientation.TopRight, Orientation.Top],
      [Orientation.Right, Orientation.TopRight],
      [Orientation.BottomLeft, Orientation.Left],
      [Orientation.Bottom, Orientation.BottomLeft],
    ],
  ],
]);

/** Counts the other neighbours of `node` in each launch space. */
function countLaunchSpaces(
  node: Node,
  other: Node,
  spaces: { vertical: readonly Orientation[]; horizontal: readonly Orientation[] },
  either: boolean,
  counts: { vertical: number; horizontal: number }
): void {
  for (const e of node.edges) {
    const adj = adjacent(node, e);
    if (adj === other) continue;
    const at = orientation(adj, node);
    if (at === Orientation.NONE) continue;
    const inVertical = spaces.vertical.includes(at);
    if (inVertical) counts.vertical++;
    // Go counts a source neighbour in both spaces, a target neighbour in the first only.
    if ((either || !inVertical) && spaces.horizontal.includes(at)) counts.horizontal++;
  }
}

/**
 * Go's `preferLaunchingVertically`: the launch that keeps out of the space the ends' other
 * neighbours route through. Where both are equal, the node ids break the tie (and the
 * preference is weak).
 */
export function preferLaunchingVertically(
  gSource: Node,
  gTarget: Node,
  o: Orientation
): { preferred: boolean; isStrong: boolean } {
  const [vSource = [], vTarget = [], hSource = [], hTarget = []] = LAUNCH_SPACES.get(o) ?? [];
  const counts = { vertical: 0, horizontal: 0 };
  countLaunchSpaces(gSource, gTarget, { vertical: vSource, horizontal: hSource }, true, counts);
  countLaunchSpaces(gTarget, gSource, { vertical: vTarget, horizontal: hTarget }, false, counts);
  if (counts.vertical === counts.horizontal) {
    return { preferred: compareEntityIds(gSource.id, gTarget.id) < 0, isStrong: false };
  }
  return { preferred: counts.vertical < counts.horizontal, isStrong: true };
}

function routeCheckers(router: OVGEdgeRouter, gEdge: Edge): RouteCheckers {
  const occupied = new RouteChecker((from, to) => {
    const overlappingEdges: Edge[] = [];
    for (const route of findOverlappingRoutes(router, from, to)) {
      router.work.step();
      overlappingEdges.push(route.gEdge);
      if (
        isDirected(gEdge) &&
        isDirected(route.gEdge) &&
        hasOpposingSegment(router.routeDirections, route, from, to, router.work)
      ) {
        return true;
      }
    }
    const canOverlap = edgeCanOverlapEdgesGuarded(
      gEdge,
      overlappingEdges,
      undefined,
      undefined,
      router.work
    );
    return overlappingEdges.length > 0 && !canOverlap;
  });
  const crossed = new RouteChecker((from, to) =>
    router.edgeSet.intersectsWithGuarded(newOVGEdge(from, to), router.work)
  );
  return { occupied, crossed };
}

const NO_ROUTE: FoundRoute = { nodes: [], distance: 0.0 };

/**
 * Go's `slingshot`: an L route, else an S route, between two nodes that are diagonal from each
 * other and in no cluster; no route (none found, or not such an edge) is an empty path.
 */
export function slingshot(router: OVGEdgeRouter, gEdge: Edge): FoundRoute {
  router.work.step();
  const gSource = gEdge.from;
  const gTarget = gEdge.to;
  if (gSource.cluster !== undefined || gTarget.cluster !== undefined) return NO_ROUTE;
  const o = orientation(gSource, gTarget);
  if (o === Orientation.NONE || hasTableColumn(gEdge) || !isDiagonal(o)) return NO_ROUTE;
  const checkers = routeCheckers(router, gEdge);
  router.work.reserveSum(gSource.edges.length, gTarget.edges.length);
  const preference = preferLaunchingVertically(gSource, gTarget, o);
  const order = preference.preferred ? [true, false] : [false, true];
  const flight = { order, ...preference, gEdge, orientation: o, checkers };
  // Between table columns, there is no L route.
  if (!isBetweenTableColumns(gEdge)) {
    const l = findLShapedRoute(router, flight);
    if (l.distance !== Infinity) return { nodes: l.nodes, distance: l.distance + router.turnCost };
  }
  return findSShapedRoute(router, flight);
}
