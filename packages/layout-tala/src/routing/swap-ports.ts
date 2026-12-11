// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/routing/swap_ports.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/routing/swap_ports.go (d2 411e9ce52): the
// SwapEdgePorts stage (`SwapAllEdgePorts`, `swapAllEdgePortsWithWorkLimit`), one node's swaps
// (`swapEdgePortsGuarded`), the swaps on one side (`swapEdgesOnSameSide`) and the crossing
// check they use (`edgesIntersect`). The swaps on adjacent sides are in swap-ports-adjacent.ts, the point
// helpers in swap-ports-points.ts.
//
// Go keeps the edges by side in a map and swaps each side in map order. A side's swaps read
// and move only its own edges' points, and the port index is built before any swap, so the
// order does not show: the port takes the sides as first seen.

import { Orientation } from '../geo/orientation.ts';
import { isVertical } from '../geo/orientation-methods.ts';
import type { Point } from '../geo/point.ts';
import { hasLargeArrowheadLabel, hasTableColumn } from '../layoutgraph/edge-arrows.ts';
import { isLoop } from '../layoutgraph/edge.ts';
import type { Edge } from '../layoutgraph/edge.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import type { Node } from '../layoutgraph/node.ts';
import { orderHierarchyFanPorts } from './fan-ports.ts';
import { PointMap } from './ovg.ts';
import {
  MAX_ROUTE_STAGE_WORK_UNITS,
  runAtomicRouteStage,
  stableSortRouteValues,
} from './route-stage-guard.ts';
import type { RouteWorkGuard } from './route-stage-guard.ts';
import { swapEdgesOnAdjacentSides } from './swap-ports-adjacent.ts';
import type { OrientationToEdges } from './swap-ports-adjacent.ts';
import {
  canSwapPorts,
  doesNotPassThroughNodesGuarded,
  pointsAt,
  swapCoordinate,
} from './swap-ports-points.ts';
import type { PortToEdges } from './swap-ports-points.ts';

/** Go's `SwapAllEdgePorts`: port swapping on every node, as one atomic route stage. */
export function swapAllEdgePorts(graph: Graph): void {
  swapAllEdgePortsWithWorkLimit(graph, MAX_ROUTE_STAGE_WORK_UNITS);
}

/** Go's `swapAllEdgePortsWithWorkLimit`: `swapAllEdgePorts` with its budget. */
export function swapAllEdgePortsWithWorkLimit(graph: Graph, workLimit: number): void {
  runAtomicRouteStage('SwapEdgePorts', graph, [], workLimit, (guard) => {
    for (const node of graph.nodes) {
      guard.step();
      swapEdgePortsGuarded(node, guard);
    }
  });
}

/** The side of `n` that a route leaves by, from its first segment. */
function leavingSide(p1: Point, p2: Point): Orientation {
  if (p1.x < p2.x) return Orientation.Right;
  if (p1.x > p2.x) return Orientation.Left;
  if (p1.y < p2.y) return Orientation.Bottom;
  return Orientation.Top;
}

/** Go's `swapEdgePortsGuarded`: one node's swaps; says whether a route changed. */
export function swapEdgePortsGuarded(n: Node, guard: RouteWorkGuard): boolean {
  const orientationToEdges: OrientationToEdges = new Map();
  const portToEdges: PortToEdges = new PointMap();
  for (const e of n.edges) {
    guard.step();
    // Go: "TODO: remove `len(e.Points) < 3` and handle straight edges".
    if (isLoop(e) || e.points.length < 3 || hasTableColumn(e)) continue;
    if (hasLargeArrowheadLabel(e)) continue;
    const [p1, p2] = pointsAt(e, n);
    const o = leavingSide(p1, p2);
    const sideEdges = orientationToEdges.get(o);
    if (sideEdges === undefined) orientationToEdges.set(o, [e]);
    else sideEdges.push(e);
    const portEdges = portToEdges.get(p1);
    if (portEdges === undefined) portToEdges.set(p1, [e]);
    else portEdges.push(e);
  }
  const swappedSameSide = swapEdgesOnSameSide(n, orientationToEdges, portToEdges, guard);
  const swappedAdjacentSides = swapEdgesOnAdjacentSides(n, orientationToEdges, portToEdges, guard);
  return swappedAdjacentSides || swappedSameSide;
}

/** Sorts a side's edges by their port along the side, then by their second bend. */
function sortSide(n: Node, o: Orientation, edges: Edge[], guard: RouteWorkGuard): void {
  const key = isVertical(o) ? 'x' : 'y';
  stableSortRouteValues(
    edges,
    (a, b) => {
      const [p1, , p3] = pointsAt(a, n);
      const [q1, , q3] = pointsAt(b, n);
      if (p1[key] === q1[key]) return p3[key] < q3[key];
      return p1[key] < q1[key];
    },
    guard
  );
}

/** Swaps the pair at `i` when their routes cross at `n` and the swap clears every node. */
function trySwapNeighbours(
  n: Node,
  o: Orientation,
  edges: Edge[],
  i: number,
  portToEdges: PortToEdges,
  guard: RouteWorkGuard
): boolean {
  const a = edges[i] as Edge;
  const b = edges[i + 1] as Edge;
  if (!edgesIntersect(a, b, n, o) || !canSwapPorts(a, b, n, portToEdges)) return false;
  const [p1, p2] = pointsAt(a, n);
  const [q1, q2] = pointsAt(b, n);
  swapCoordinate(p1, q1, o);
  swapCoordinate(p2, q2, o);
  if (doesNotPassThroughNodesGuarded(n.graph as Graph, [n], [p1, p2], [q1, q2], guard)) {
    edges[i] = b;
    edges[i + 1] = a;
    return true;
  }
  swapCoordinate(p1, q1, o);
  swapCoordinate(p2, q2, o);
  return false;
}

/**
 * Go's `swapEdgesOnSameSide`: swaps the ports of neighbouring edges on one side of `n` whose
 * routes cross there.
 *
 * .       input                       output
 * .       ┌──────────                ┌────────────
 * .    ┌──┼─────────────             |  ┌─────────────
 * . ┌──┴──┴──────┐                ┌──┴──┴──────┐
 * . │            ├───┐            │            ├───────┐
 * . │    n       ├───┼───┐        │     n      ├───┐   │
 * . └────────────┘   │   │        └────────────┘   │   │
 */
function swapEdgesOnSameSide(
  n: Node,
  orientationToEdges: OrientationToEdges,
  portToEdges: PortToEdges,
  guard: RouteWorkGuard
): boolean {
  let swapped = false;
  for (const [o, edges] of orientationToEdges) {
    guard.step();
    sortSide(n, o, edges, guard);
    if (orderHierarchyFanPorts(n, o, edges, guard)) {
      swapped = true;
      continue;
    }
    for (let i = 0; i < edges.length - 1; i++) {
      guard.step();
      if (trySwapNeighbours(n, o, edges, i, portToEdges, guard)) swapped = true;
    }
  }
  return swapped;
}

/**
 * Go's `edgesIntersect`: the first two segments of `e1` and `e2` at `n`, leaving by side `o`,
 * cross.
 */
/**
 * For each side Go's `edgesIntersect` handles: the axis along the side's ports, whether the
 * first edge's bend comes first when its coordinate is smaller, and the other axis.
 */
const INTERSECT_AXES: ReadonlyMap<Orientation, { along: 'x' | 'y'; smaller: boolean }> = new Map([
  [Orientation.Left, { along: 'x', smaller: true }],
  [Orientation.Right, { along: 'x', smaller: false }],
  [Orientation.Top, { along: 'y', smaller: true }],
  [Orientation.Bottom, { along: 'y', smaller: false }],
]);

function edgesIntersect(e1: Edge, e2: Edge, n: Node, o: Orientation): boolean {
  const axes = INTERSECT_AXES.get(o);
  if (axes === undefined) return false;
  const [p1, p2, p3] = pointsAt(e1, n);
  const [q1, q2, q3] = pointsAt(e2, n);
  const { along, smaller } = axes;
  const across = along === 'x' ? 'y' : 'x';
  const before = (a: number, b: number): boolean => (smaller ? a < b : a > b);
  return (
    (before(p2[along], q2[along]) && q3[across] < p1[across]) ||
    (before(q2[along], p2[along]) && p3[across] > q1[across])
  );
}
