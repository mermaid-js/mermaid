// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/routing/route.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/routing/route.go (d2 411e9ce52): a searched
// route (`Route`), its turn points (`createSegmentEndpoints`), `isEntireColinear` and
// `canSwapEdgesGuarded`.

import { copyPoint, samePoint } from '../geo/point.ts';
import type { Point } from '../geo/point.ts';
import { isDiagonal, isHorizontal, isVertical } from '../geo/orientation-methods.ts';
import { hasTableColumn } from '../layoutgraph/edge-arrows.ts';
import type { Edge } from '../layoutgraph/edge.ts';
import { orientation } from '../layoutgraph/node-geometry.ts';
import type { OVGNode } from './ovg-node.ts';
import type { WorkBudget } from './work.ts';

/**
 * Go's `Route`: an edge's path through the OVG, from its source's center through its ports to
 * its target's center. `fromPort` and `toPort` are values, as Go's `geo.Point` fields are.
 */
export interface Route {
  gEdge: Edge;
  ovgNodes: OVGNode[];
  fromPort: Point;
  toPort: Point;
}

/** Go's `(*Route).createSegmentEndpoints`: copies of the ports and the turn points between. */
export function createSegmentEndpoints(r: Route): Point[] {
  const nodes = r.ovgNodes;
  const points: Point[] = [copyPoint((nodes[1] as OVGNode).point)];
  for (let i = 2; i < nodes.length - 2; i++) {
    const last = (nodes[i - 1] as OVGNode).point;
    const current = (nodes[i] as OVGNode).point;
    const next = (nodes[i + 1] as OVGNode).point;
    if (current.x === last.x && current.x !== next.x) points.push(copyPoint(current));
    else if (current.y === last.y && current.y !== next.y) points.push(copyPoint(current));
  }
  points.push(copyPoint((nodes[nodes.length - 2] as OVGNode).point));
  return points;
}

function spans(a: number, b: number): [number, number] {
  return a < b ? [a, b] : [b, a];
}

/** The route between its ports lies on one line within `lo` to `hi`. */
function colinearWithin(
  r: Route,
  vertical: boolean,
  axis: number,
  [lo, hi]: [number, number]
): boolean {
  for (let i = 1; i < r.ovgNodes.length - 2; i++) {
    const from = (r.ovgNodes[i] as OVGNode).point;
    const to = (r.ovgNodes[i + 1] as OVGNode).point;
    const onLine = vertical ? from.x === axis && to.x === axis : from.y === axis && to.y === axis;
    if (!onLine) return false;
    const [rMin, rMax] = vertical ? spans(from.y, to.y) : spans(from.x, to.x);
    if (rMin < lo || rMax > hi) return false;
  }
  return true;
}

/** Go's `(*Route).isEntireColinear`: the whole route lies on the segment `from`-`to`. */
export function isEntireColinear(r: Route, from: OVGNode, to: OVGNode): boolean {
  if (from.point.y === to.point.y) {
    return colinearWithin(r, false, from.point.y, spans(from.point.x, to.point.x));
  }
  if (from.point.x === to.point.x) {
    return colinearWithin(r, true, from.point.x, spans(from.point.y, to.point.y));
  }
  return false;
}

function sameEnds(r: Route, r2: Route): boolean {
  const a = r.gEdge;
  const b = r2.gEdge;
  return (a.from === b.from && a.to === b.to) || (a.from === b.to && a.to === b.from);
}

/** The ports of two parallel routes are on the same side of each node. */
function portsAligned(r: Route, r2: Route): boolean {
  const a = r.gEdge;
  const b = r2.gEdge;
  if (a.from !== b.from || a.to !== b.to) return true;
  const o = orientation(a.from, a.to);
  if (isVertical(o) && (r.fromPort.y !== r2.fromPort.y || r.toPort.y !== r2.toPort.y)) {
    return false;
  }
  if (isHorizontal(o) && (r.fromPort.x !== r2.fromPort.x || r.toPort.x !== r2.toPort.x)) {
    return false;
  }
  return true;
}

function sharesAPort(route: Route, other: Route): boolean {
  return (
    samePoint(route.fromPort, other.fromPort) ||
    samePoint(route.fromPort, other.toPort) ||
    samePoint(route.toPort, other.fromPort) ||
    samePoint(route.toPort, other.toPort)
  );
}

/**
 * Go's `(*Route).canSwapEdgesGuarded`: two routes between the same two nodes, not diagonal,
 * whose ports are on the same sides and used by no other route, can trade edges.
 */
export function canSwapEdgesGuarded(
  r: Route,
  r2: Route,
  allRoutes: readonly Route[],
  guard: WorkBudget | undefined
): boolean {
  if (hasTableColumn(r.gEdge) || hasTableColumn(r2.gEdge)) return false;
  if (r.gEdge.from === r.gEdge.to || r2.gEdge.from === r2.gEdge.to) return false;
  if (!sameEnds(r, r2)) return false;
  if (isDiagonal(orientation(r.gEdge.from, r.gEdge.to))) return false;
  if (!portsAligned(r, r2)) return false;
  for (const r3 of allRoutes) {
    guard?.step();
    if (r === r3 || r2 === r3) continue;
    if (sharesAPort(r, r3) || sharesAPort(r2, r3)) return false;
  }
  return true;
}
