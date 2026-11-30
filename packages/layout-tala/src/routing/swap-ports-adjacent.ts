// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/routing/swap_ports.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/routing/swap_ports.go (d2 411e9ce52):
// `swapEdgesOnAdjacentSides`, which swaps the first segments of two crossing edges that leave
// `n` on adjacent sides (top or bottom with left or right) and keeps the swap when one of the
// two routes then gets simpler.
//
// .       input                    output
// .           │                      │
// .    ┌──────┼──────          ┌─────┘
// .    │      │                │      ┌───────
// . ┌──┴───┐  │             ┌──┴───┐  │
// . │  n   ├──┘             │  n   ├──┘
// . └──────┘                └──────┘

import { intersectionPoint } from '../geo/intersections.ts';
import { Orientation } from '../geo/orientation.ts';
import { copyPoint } from '../geo/point.ts';
import type { Point } from '../geo/point.ts';
import type { Edge } from '../layoutgraph/edge.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import type { Node } from '../layoutgraph/node.ts';
import type { RouteWorkGuard } from './route-stage-guard.ts';
import {
  canSwapPorts,
  copyEdgePointsGuarded,
  insertEdgePointGuarded,
  pointsAt,
  swapPoints,
} from './swap-ports-points.ts';
import type { PortToEdges } from './swap-ports-points.ts';
import { refineEdgeGuarded } from './swap-ports-refine.ts';
import { PATH_NODE_PROXIMITY_FLOOR } from './tuning.ts';

/** Go's `map[geo.Orientation][]*layoutgraph.Edge`: the edges at `n`, by the side they leave. */
export type OrientationToEdges = Map<Orientation, Edge[]>;

/**
 * Inserts a copy of `intersection` into `edge` next to its second point at `n`, and moves that
 * new segment off the crossing (half a proximity floor right or up), with the second point.
 */
function insertShiftedIntersection(
  edge: Edge,
  n: Node,
  second: Point,
  intersection: Point,
  guard: RouteWorkGuard
): void {
  const intersectionOffset = PATH_NODE_PROXIMITY_FLOOR / 2;
  const copy = copyPoint(intersection);
  const index = edge.from === n ? 2 : edge.points.length - 2;
  insertEdgePointGuarded(edge, copy, index, guard);
  if (copy.x === second.x) {
    copy.x += intersectionOffset;
    second.x += intersectionOffset;
  } else {
    copy.y -= intersectionOffset;
    second.y -= intersectionOffset;
  }
}

/** Tries one pair: true when the swap is kept. */
function trySwapPair(g: Graph, n: Node, aEdge: Edge, bEdge: Edge, guard: RouteWorkGuard): boolean {
  const [a1, a2, a3] = pointsAt(aEdge, n);
  const [b1, b2, b3] = pointsAt(bEdge, n);
  const intersection = intersectionPoint(a2, a3, b2, b3);
  if (intersection === undefined) return false;
  const aPoints = copyEdgePointsGuarded(aEdge, guard);
  const bPoints = copyEdgePointsGuarded(bEdge, guard);
  // Swap the first segments of the edges.
  swapPoints(a1, b1);
  swapPoints(a2, b2);
  insertShiftedIntersection(aEdge, n, a2, intersection, guard);
  insertShiftedIntersection(bEdge, n, b2, intersection, guard);
  const aImproved = refineEdgeGuarded(g, aEdge, guard);
  const bImproved = refineEdgeGuarded(g, bEdge, guard);
  if (!aImproved && !bImproved) {
    // Neither route got simpler: two more bends for one crossing. Go back.
    aEdge.points = aPoints;
    bEdge.points = bPoints;
    return false;
  }
  return true;
}

/** Go's `swapEdgesOnAdjacentSides`. */
export function swapEdgesOnAdjacentSides(
  n: Node,
  orientationToEdges: OrientationToEdges,
  portToEdges: PortToEdges,
  guard: RouteWorkGuard
): boolean {
  let swapped = false;
  const topBottomEdges = [
    ...(orientationToEdges.get(Orientation.Top) ?? []),
    ...(orientationToEdges.get(Orientation.Bottom) ?? []),
  ];
  const leftRightEdges = [
    ...(orientationToEdges.get(Orientation.Left) ?? []),
    ...(orientationToEdges.get(Orientation.Right) ?? []),
  ];
  for (const aEdge of topBottomEdges) {
    guard.step();
    if (swapWithSideEdges(n, aEdge, leftRightEdges, portToEdges, guard)) swapped = true;
  }
  return swapped;
}

/** One top or bottom edge against every left or right edge: true when a swap is kept. */
function swapWithSideEdges(
  n: Node,
  aEdge: Edge,
  leftRightEdges: readonly Edge[],
  portToEdges: PortToEdges,
  guard: RouteWorkGuard
): boolean {
  let swapped = false;
  for (const bEdge of leftRightEdges) {
    guard.step();
    // An earlier swap may have made a route straight.
    if (aEdge.points.length <= 2) break;
    if (bEdge.points.length <= 2 || !canSwapPorts(aEdge, bEdge, n, portToEdges)) continue;
    if (trySwapPair(n.graph as Graph, n, aEdge, bEdge, guard)) swapped = true;
  }
  return swapped;
}
