// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/placementcost/edge_length.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/placementcost/edge_length.go (d2 411e9ce52):
// the part of `evaluateNodeEdgeLength` that finds where an edge would run between its two
// replacement nodes (straight, in an L or in a semi-diagonal) and whether another node blocks
// that route.

import { Orientation } from '../geo/orientation.ts';
import { isDiagonal } from '../geo/orientation-methods.ts';
import { newPoint } from '../geo/point.ts';
import type { Point } from '../geo/point.ts';
import {
  effectiveContainer,
  isClusterVessel,
  isDescendantOf,
  nearestSharedAncestor,
  passesThrough,
} from '../layoutgraph/node-geometry.ts';
import type { Node } from '../layoutgraph/node.ts';
import type { EdgeView } from './edge-view.ts';
import { SIDE_EDGE_SPACING } from './geometry.ts';
import { excludesNode } from './obstruction-bounds.ts';
import type { ObstructionBounds } from './obstruction-bounds.ts';

/** Where the edge runs: its end points and how far from a straight line it is. */
export interface RouteEnds {
  nodeVal: Point;
  adjacentVal: Point;
  isDiagonal: boolean;
  /**
   * An L-shaped route exists on each side, because the nodes overlap on the axis but are not
   * aligned on it (Go's "semi-diagonal").
   */
  isSemiDiagonal: boolean;
}

/** Go's `calculateHorizontalMidpoint`: the middle of the nodes' overlap in x. */
function horizontalMidpoint(a: Node, b: Node): { mid: number; semiDiagonal: boolean } {
  const ax = (a.topLeft as Point).x;
  const bx = (b.topLeft as Point).x;
  const ceil = Math.min(ax + a.width, bx + b.width);
  const floor = Math.max(ax, bx);
  const mid = (floor + ceil) / 2;
  const semiDiagonal =
    Math.abs(ax - bx) > SIDE_EDGE_SPACING ||
    Math.abs(ax + a.width - (bx + b.width)) > SIDE_EDGE_SPACING;
  return { mid, semiDiagonal };
}

/** Go's `calculateVerticalMidpoint`: the middle of the nodes' overlap in y. */
function verticalMidpoint(a: Node, b: Node): { mid: number; semiDiagonal: boolean } {
  const ay = (a.topLeft as Point).y;
  const by = (b.topLeft as Point).y;
  const ceil = Math.min(ay + a.height, by + b.height);
  const floor = Math.max(ay, by);
  const mid = (floor + ceil) / 2;
  const semiDiagonal =
    Math.abs(ay - by) > SIDE_EDGE_SPACING ||
    Math.abs(ay + a.height - (by + b.height)) > SIDE_EDGE_SPACING;
  return { mid, semiDiagonal };
}

/** The route ends of an edge between two nodes whose boxes are known (sizes included). */
export function sizedRouteEnds(view: EdgeView, edgeDir: Orientation): RouteEnds {
  const a = view.nodeReplacement;
  const b = view.adjacentReplacement;
  const aTop = a.topLeft as Point;
  const bTop = b.topLeft as Point;
  const ends: RouteEnds = {
    nodeVal: aTop,
    adjacentVal: bTop,
    isDiagonal: isDiagonal(edgeDir),
    isSemiDiagonal: false,
  };
  switch (edgeDir) {
    case Orientation.Top: {
      const { mid, semiDiagonal } = horizontalMidpoint(a, b);
      ends.nodeVal = newPoint(mid, aTop.y + a.height);
      ends.adjacentVal = newPoint(mid, bTop.y);
      ends.isSemiDiagonal = semiDiagonal;
      break;
    }
    case Orientation.Bottom: {
      const { mid, semiDiagonal } = horizontalMidpoint(a, b);
      ends.nodeVal = newPoint(mid, aTop.y);
      ends.adjacentVal = newPoint(mid, bTop.y + b.height);
      ends.isSemiDiagonal = semiDiagonal;
      break;
    }
    case Orientation.Left: {
      const { mid, semiDiagonal } = verticalMidpoint(a, b);
      ends.nodeVal = newPoint(aTop.x + a.width, mid);
      ends.adjacentVal = newPoint(bTop.x, mid);
      ends.isSemiDiagonal = semiDiagonal;
      break;
    }
    case Orientation.Right: {
      const { mid, semiDiagonal } = verticalMidpoint(a, b);
      ends.nodeVal = newPoint(aTop.x, mid);
      ends.adjacentVal = newPoint(bTop.x + b.width, mid);
      ends.isSemiDiagonal = semiDiagonal;
      break;
    }
    case Orientation.TopLeft:
    case Orientation.TopRight:
    case Orientation.BottomLeft:
    case Orientation.BottomRight: {
      const centers = view.centers();
      ends.nodeVal = centers.node;
      ends.adjacentVal = centers.adjacent;
      break;
    }
    case Orientation.NONE:
      break;
  }
  if (a.cluster !== undefined || b.cluster !== undefined) {
    clusterRouteEnds(view, edgeDir, ends);
  }
  return ends;
}

/**
 * Where a route to or from a cluster runs: even a diagonal route uses the boundaries, or else
 * a line passes through innocent siblings.
 */
function clusterRouteEnds(view: EdgeView, edgeDir: Orientation, ends: RouteEnds): void {
  const a = view.nodeReplacement;
  const b = view.adjacentReplacement;
  const aTop = a.topLeft as Point;
  const bTop = b.topLeft as Point;
  ends.isSemiDiagonal = false;
  ends.isDiagonal = false;
  const centers = view.centers();
  switch (edgeDir) {
    case Orientation.Top:
    case Orientation.TopLeft:
    case Orientation.TopRight:
      ends.nodeVal = newPoint(centers.node.x, aTop.y + a.height);
      ends.adjacentVal = newPoint(centers.adjacent.x, bTop.y);
      break;
    case Orientation.Bottom:
    case Orientation.BottomLeft:
    case Orientation.BottomRight:
      ends.nodeVal = newPoint(centers.node.x, aTop.y);
      ends.adjacentVal = newPoint(centers.adjacent.x, bTop.y + b.height);
      break;
    case Orientation.Left:
      ends.nodeVal = newPoint(aTop.x + a.width, centers.node.y);
      ends.adjacentVal = newPoint(bTop.x, centers.adjacent.y);
      break;
    case Orientation.Right:
      ends.nodeVal = newPoint(aTop.x, centers.node.y);
      ends.adjacentVal = newPoint(bTop.x + b.width, centers.adjacent.y);
      break;
    case Orientation.NONE:
      break;
  }
}

/** The state of one obstruction scan: which routes the nodes seen so far block. */
interface RouteScan {
  bestRouteBlocked: boolean;
  alternateRouteBlocked: boolean;
  passesThroughCornerA: boolean;
  passesThroughCornerB: boolean;
  /** The L shape that goes clockwise is blocked. */
  isL1Blocked: boolean;
  /** The L shape that goes counterclockwise is blocked. */
  isL2Blocked: boolean;
}

/** Go's `checkBestRouteBlocked`: whether `otherNode` blocks the best route. */
function checkBestRouteBlocked(
  other: Node,
  view: EdgeView,
  ends: RouteEnds,
  scan: RouteScan
): boolean {
  // Obstructions are initialized as siblings of endpoints, but we still need to eliminate
  // cases: the obstruction is one of the end nodes (already checked) or a child of one of the
  // end nodes (applicable when a child is connected to its container).
  if (
    isDescendantOf(other, view.nodeReplacement) ||
    isDescendantOf(other, view.adjacentReplacement)
  ) {
    return false;
  }
  const { nodeVal, adjacentVal } = ends;
  if (!ends.isDiagonal) return passesThrough(other, nodeVal, adjacentVal);
  if (
    !scan.passesThroughCornerA &&
    (passesThrough(other, nodeVal, newPoint(nodeVal.x, adjacentVal.y)) ||
      passesThrough(other, adjacentVal, newPoint(nodeVal.x, adjacentVal.y)))
  ) {
    scan.passesThroughCornerA = true;
  }
  if (
    !scan.passesThroughCornerB &&
    (passesThrough(other, nodeVal, newPoint(adjacentVal.x, nodeVal.y)) ||
      passesThrough(other, adjacentVal, newPoint(adjacentVal.x, nodeVal.y)))
  ) {
    scan.passesThroughCornerB = true;
  }
  return scan.passesThroughCornerA && scan.passesThroughCornerB;
}

/** `other` crosses either of two segments. */
function crossesEither(
  other: Node,
  first: readonly [Point, Point],
  second: readonly [Point, Point]
): boolean {
  return passesThrough(other, first[0], first[1]) || passesThrough(other, second[0], second[1]);
}

/**
 * The L shape through the lower middle `lowerMidX` of two nodes that overlap in x, as `a` and
 * `b` lie: blocked when `other` crosses either leg.
 */
function lowerLBlockedAbove(
  other: Node,
  [ax, bx]: readonly [number, number],
  [aCenter, bCenter]: readonly [Point, Point],
  lowerMidX: number
): boolean {
  if (ax < bx) {
    return crossesEither(
      other,
      [newPoint(lowerMidX, aCenter.y), newPoint(lowerMidX, bCenter.y)],
      [newPoint(lowerMidX, bCenter.y), bCenter]
    );
  }
  if (ax > bx) {
    return crossesEither(
      other,
      [aCenter, newPoint(lowerMidX, aCenter.y)],
      [newPoint(lowerMidX, bCenter.y), newPoint(lowerMidX, aCenter.y)]
    );
  }
  return false;
}

/** The L shape through the upper middle `upperMidX`: `lowerLBlockedAbove` for the far sides. */
function upperLBlockedAbove(
  other: Node,
  [aRight, bRight]: readonly [number, number],
  [aCenter, bCenter]: readonly [Point, Point],
  upperMidX: number
): boolean {
  if (aRight > bRight) {
    return crossesEither(
      other,
      [newPoint(upperMidX, aCenter.y), newPoint(upperMidX, bCenter.y)],
      [bCenter, newPoint(upperMidX, bCenter.y)]
    );
  }
  if (aRight < bRight) {
    return crossesEither(
      other,
      [aCenter, newPoint(upperMidX, aCenter.y)],
      [newPoint(upperMidX, bCenter.y), newPoint(upperMidX, aCenter.y)]
    );
  }
  return false;
}

/** The L shapes of two nodes that overlap in x (one above the other). */
function alternateAbove(
  other: Node,
  a: Node,
  b: Node,
  aCenter: Point,
  bCenter: Point,
  scan: RouteScan
): void {
  const ax = (a.topLeft as Point).x;
  const bx = (b.topLeft as Point).x;
  const floor = Math.max(ax, bx);
  const ceil = Math.min(ax + a.width, bx + b.width);
  const centers = [aCenter, bCenter] as const;
  if (!scan.isL2Blocked) {
    const minX = Math.min(ax, bx);
    const lowerMidX = minX + Math.abs(floor - minX) / 2;
    if (lowerLBlockedAbove(other, [ax, bx], centers, lowerMidX)) scan.isL2Blocked = true;
  }
  if (!scan.isL1Blocked) {
    const maxX = Math.max(ax + a.width, bx + b.width);
    const upperMidX = maxX - Math.abs(ceil - maxX) / 2;
    if (upperLBlockedAbove(other, [ax + a.width, bx + b.width], centers, upperMidX)) {
      scan.isL1Blocked = true;
    }
  }
}

/** The L shape through the lower middle `lowerMidY` of two nodes that overlap in y. */
function lowerLBlockedBeside(
  other: Node,
  [ay, by]: readonly [number, number],
  [aCenter, bCenter]: readonly [Point, Point],
  lowerMidY: number
): boolean {
  if (ay < by) {
    return crossesEither(
      other,
      [newPoint(aCenter.x, lowerMidY), newPoint(bCenter.x, lowerMidY)],
      [bCenter, newPoint(bCenter.x, lowerMidY)]
    );
  }
  if (ay > by) {
    return crossesEither(
      other,
      [aCenter, newPoint(aCenter.x, lowerMidY)],
      [newPoint(bCenter.x, lowerMidY), newPoint(aCenter.x, lowerMidY)]
    );
  }
  return false;
}

/** The L shape through the upper middle `upperMidY` of two nodes that overlap in y. */
function upperLBlockedBeside(
  other: Node,
  [aBottom, bBottom]: readonly [number, number],
  [aCenter, bCenter]: readonly [Point, Point],
  upperMidY: number
): boolean {
  if (aBottom > bBottom) {
    return crossesEither(
      other,
      [newPoint(aCenter.x, upperMidY), newPoint(bCenter.x, upperMidY)],
      [bCenter, newPoint(bCenter.x, upperMidY)]
    );
  }
  if (aBottom < bBottom) {
    return crossesEither(
      other,
      [aCenter, newPoint(aCenter.x, upperMidY)],
      [newPoint(bCenter.x, upperMidY), newPoint(aCenter.x, upperMidY)]
    );
  }
  return false;
}

/** The L shapes of two nodes that overlap in y (one beside the other). */
function alternateBeside(
  other: Node,
  a: Node,
  b: Node,
  aCenter: Point,
  bCenter: Point,
  scan: RouteScan
): void {
  const ay = (a.topLeft as Point).y;
  const by = (b.topLeft as Point).y;
  const floor = Math.max(ay, by);
  const ceil = Math.min(ay + a.height, by + b.height);
  const centers = [aCenter, bCenter] as const;
  if (!scan.isL1Blocked) {
    const minY = Math.min(ay, by);
    const lowerMidY = minY + Math.abs(floor - minY) / 2;
    if (lowerLBlockedBeside(other, [ay, by], centers, lowerMidY)) scan.isL1Blocked = true;
  }
  if (!scan.isL2Blocked) {
    const maxY = Math.max(ay + a.height, by + b.height);
    const upperMidY = maxY - Math.abs(ceil - maxY) / 2;
    if (upperLBlockedBeside(other, [ay + a.height, by + b.height], centers, upperMidY)) {
      scan.isL2Blocked = true;
    }
  }
}

/**
 * Go's `checkAlternateRouteBlocked`: whether `otherNode` blocks both L shapes of a
 * semi-diagonal edge. Go's `Bottom` and `Right` cases swap the two nodes and their centers,
 * run the `Top` or `Left` code and swap back; the port passes them in the swapped order.
 */
function checkAlternateRouteBlocked(other: Node, view: EdgeView, scan: RouteScan): boolean {
  const a = view.nodeReplacement;
  const b = view.adjacentReplacement;
  if (isDescendantOf(other, a) || isDescendantOf(other, b)) return false;
  const centers = view.centers();
  switch (view.edgeDirection()) {
    case Orientation.Top:
      alternateAbove(other, a, b, centers.node, centers.adjacent, scan);
      break;
    case Orientation.Bottom:
      alternateAbove(other, b, a, centers.adjacent, centers.node, scan);
      break;
    case Orientation.Left:
      alternateBeside(other, a, b, centers.node, centers.adjacent, scan);
      break;
    case Orientation.Right:
      alternateBeside(other, b, a, centers.adjacent, centers.node, scan);
      break;
    case Orientation.TopLeft:
    case Orientation.TopRight:
    case Orientation.BottomLeft:
    case Orientation.BottomRight:
    case Orientation.NONE:
      throw new Error('did not expect diagonal');
  }
  return scan.isL1Blocked && scan.isL2Blocked;
}

/** The ways out of a semi-diagonal that the ports alone already block. */
function initialLBlocks(view: EdgeView, scan: RouteScan): void {
  const a = view.nodeReplacement;
  const b = view.adjacentReplacement;
  const aTop = a.topLeft as Point;
  const bTop = b.topLeft as Point;
  switch (view.edgeDirection()) {
    case Orientation.Left:
    case Orientation.Right:
      if (Math.abs(aTop.y - bTop.y) <= SIDE_EDGE_SPACING) scan.isL1Blocked = true;
      else if (Math.abs(aTop.y + a.height - (bTop.y + b.height)) <= SIDE_EDGE_SPACING) {
        scan.isL2Blocked = true;
      }
      break;
    case Orientation.Top:
    case Orientation.Bottom:
      if (Math.abs(aTop.x - bTop.x) <= SIDE_EDGE_SPACING) scan.isL2Blocked = true;
      else if (Math.abs(aTop.x + a.width - (bTop.x + b.width)) <= SIDE_EDGE_SPACING) {
        scan.isL1Blocked = true;
      }
      break;
    case Orientation.TopLeft:
    case Orientation.TopRight:
    case Orientation.BottomLeft:
    case Orientation.BottomRight:
    case Orientation.NONE:
      break;
  }
}

/**
 * Go's `obstructionKeys` walk: the children lists of the containers from each replacement up to
 * the nearest shared ancestor. Each container's children are listed once.
 */
function obstructionSets(view: EdgeView): (readonly Node[])[] {
  const graph = view.node.graph;
  const sets: (readonly Node[])[] = [];
  const keys = new Set<Node | undefined>();
  const ancestor = nearestSharedAncestor(view.nodeReplacement, view.adjacentReplacement);
  for (const start of [view.nodeReplacement, view.adjacentReplacement]) {
    let curr = effectiveContainer(start);
    for (;;) {
      if (keys.has(curr)) break;
      sets.push(graph?.containers.get(curr) ?? []);
      keys.add(curr);
      if (curr === undefined) break;
      curr = effectiveContainer(curr);
      if (curr === ancestor) break;
    }
  }
  return sets;
}

/** Whether `obstruction` is a node the scan looks at, given the endpoints. */
function isRelevantObstruction(
  obstruction: Node,
  view: EdgeView,
  bounds: ObstructionBounds
): boolean {
  const a = view.nodeReplacement;
  const b = view.adjacentReplacement;
  if (excludesNode(bounds, obstruction)) return false;
  if (isDescendantOf(a, obstruction) || isDescendantOf(b, obstruction)) return false;
  // Used during initialization, or a sibling from a subgraph that has not gone yet.
  if (obstruction.topLeft === undefined) return false;
  // Not in the same subgraph, which can happen during placement.
  if (obstruction.graph !== a.graph) return false;
  if (obstruction === a || obstruction === b) return false;
  // Penalties are calculated elsewhere for cluster nodes, so do not double count.
  if (
    isClusterVessel(obstruction) &&
    ((a.cluster !== undefined && a.cluster.vessel === obstruction) ||
      (b.cluster !== undefined && b.cluster.vessel === obstruction))
  ) {
    return false;
  }
  return true;
}

/** The outcome of the obstruction scan of one edge. */
export interface RouteBlocking {
  bestRouteBlocked: boolean;
  alternateRouteBlocked: boolean;
}

/**
 * Looks at one obstruction: whether it blocks the best route and, when the best route is
 * blocked, the alternate one. Returns whether both routes are now blocked.
 */
function scanObstruction(
  obstruction: Node,
  view: EdgeView,
  ends: RouteEnds,
  scan: RouteScan
): boolean {
  if (!scan.bestRouteBlocked && checkBestRouteBlocked(obstruction, view, ends, scan)) {
    scan.bestRouteBlocked = true;
  }
  if (
    scan.bestRouteBlocked &&
    !scan.alternateRouteBlocked &&
    checkAlternateRouteBlocked(obstruction, view, scan)
  ) {
    scan.alternateRouteBlocked = true;
  }
  return scan.bestRouteBlocked && scan.alternateRouteBlocked;
}

/** Scans the obstructions of one container; true when both routes are blocked. */
function scanSet(
  obstructions: readonly Node[],
  view: EdgeView,
  ends: RouteEnds,
  bounds: ObstructionBounds,
  scan: RouteScan
): boolean {
  for (const obstruction of obstructions) {
    if (!isRelevantObstruction(obstruction, view, bounds)) continue;
    if (scanObstruction(obstruction, view, ends, scan)) return true;
  }
  return false;
}

/**
 * The obstruction scan of `evaluateNodeEdgeLength`: whether other nodes block the best route
 * of the edge and, for a semi-diagonal, the alternate L shapes.
 */
export function scanRouteBlocking(
  view: EdgeView,
  ends: RouteEnds,
  bounds: ObstructionBounds
): RouteBlocking {
  const scan: RouteScan = {
    bestRouteBlocked: false,
    alternateRouteBlocked: !ends.isSemiDiagonal,
    passesThroughCornerA: false,
    passesThroughCornerB: false,
    isL1Blocked: false,
    isL2Blocked: false,
  };
  if (ends.isSemiDiagonal) initialLBlocks(view, scan);

  // Stops at the obstruction that blocks both routes.
  for (const obstructions of obstructionSets(view)) {
    if (scanSet(obstructions, view, ends, bounds, scan)) break;
  }
  return {
    bestRouteBlocked: scan.bestRouteBlocked,
    alternateRouteBlocked: scan.alternateRouteBlocked,
  };
}
