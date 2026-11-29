// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/routing/edge_simplify.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/routing/edge_simplify.go (d2 411e9ce52):
// `SimplifyEdgeRoutes`, which removes a detour that routing through OVG nodes left (an S of
// four bends turned into an L), with `simplifyPoints` and the segment and obstacle tests it
// uses. `simplifyPoints` is split into the pattern test (`simplificationPattern`), the check of
// both replacement legs (`replacementObstructed`) and its loop.

import type { Point } from '../geo/point.ts';
import type { Edge } from '../layoutgraph/edge.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import type { Node } from '../layoutgraph/node.ts';
import { containsPoint, isDescendantOf } from '../layoutgraph/node-geometry.ts';
import { intersects } from './geometry.ts';
import { MAX_ROUTE_STAGE_WORK_UNITS, runAtomicRouteStage } from './route-stage-guard.ts';
import type { RouteWorkGuard } from './route-stage-guard.ts';

/**
 * Go's `SimplifyEdgeRoutes`: removes unnecessary bends that the OVG left in each route, one
 * simplification per pass until a pass removes nothing. Atomic: a throw restores every route.
 */
export function routingSimplifyEdgeRoutes(g: Graph): void {
  simplifyEdgeRoutesWithLimit(g, MAX_ROUTE_STAGE_WORK_UNITS);
}

/** Go's `simplifyEdgeRoutesWithLimit`. */
export function simplifyEdgeRoutesWithLimit(g: Graph, workLimit: number): void {
  runAtomicRouteStage('SimplifyEdgeRoutes', g, [], workLimit, (guard) => {
    for (const edge of g.edges) {
      guard.step();
      for (let changed = true; changed; ) {
        const newPoints = simplifyPoints(g, edge, guard);
        changed = newPoints.length < edge.points.length;
        if (changed) edge.points = newPoints;
      }
    }
  });
}

/** The two segment directions of one axis: `vec` and `isAxis` of Go's locals. */
interface Leg {
  readonly dx: number;
  readonly dy: number;
  readonly horizontal: boolean;
  readonly vertical: boolean;
}

function leg(a: Point, b: Point): Leg {
  return {
    dx: b.x - a.x,
    dy: b.y - a.y,
    horizontal: isHorizontalSegment(a, b),
    vertical: isVerticalSegment(a, b),
  };
}

function opposite(a: number, b: number): boolean {
  return (a > 0 && b < 0) || (a < 0 && b > 0);
}

function same(a: number, b: number): boolean {
  return (a > 0 && b > 0) || (a < 0 && b < 0);
}

/**
 * Go's pattern test: p2→p3 and p4→p5 parallel and opposite, p1→p2 and p3→p4 perpendicular to
 * them and in the same direction.
 */
function simplificationPattern(p: readonly Point[]): boolean {
  const [l1, l2, l3, l4] = [
    leg(p[0]!, p[1]!),
    leg(p[1]!, p[2]!),
    leg(p[2]!, p[3]!),
    leg(p[3]!, p[4]!),
  ];
  const isOppositeVerticals = l2.vertical && l4.vertical && opposite(l2.dy, l4.dy);
  const isSameHorizontals = l1.horizontal && l3.horizontal && same(l1.dx, l3.dx);
  const isOppositeHorizontals = l2.horizontal && l4.horizontal && opposite(l2.dx, l4.dx);
  const isSameVerticals = l1.vertical && l3.vertical && same(l1.dy, l3.dy);
  return (isOppositeVerticals && isSameHorizontals) || (isOppositeHorizontals && isSameVerticals);
}

/**
 * Go's obstruction check: both emitted legs must be legal, and a leg at an end must keep the
 * signed approach into its port.
 */
function replacementObstructed(
  g: Graph,
  edge: Edge,
  window: readonly Point[],
  ends: readonly [atStart: boolean, atEnd: boolean],
  intersection: Point,
  guard: RouteWorkGuard
): boolean {
  const [p1, p2, , p4, p5] = window as [Point, Point, Point, Point, Point];
  const [atStart, atEnd] = ends;
  let hasObstruction = false;
  if (atStart && containsPoint(edge.from, p1, 1) && !sameRouteDirection(p1, p2, p1, intersection)) {
    hasObstruction = true;
  }
  if (atEnd && containsPoint(edge.to, p5, 1) && !sameRouteDirection(p4, p5, intersection, p5)) {
    hasObstruction = true;
  }
  for (const [a, b] of [
    [p1, intersection],
    [intersection, p5],
  ] as const) {
    hasObstruction = lineIntersectsUnrelatedNode(g, edge, a, b, guard) || hasObstruction;
    hasObstruction = lineIntersectsOtherEdges(g, edge, a, b, guard) || hasObstruction;
  }
  return hasObstruction;
}

/**
 * Go's `simplifyPoints`: the route with its first removable S shape replaced by an L, or the
 * route itself when there is none. At most one simplification per call.
 */
export function simplifyPoints(g: Graph, edge: Edge, guard: RouteWorkGuard): Point[] {
  const points = edge.points;
  if (points.length < 5) {
    guard.step();
    return points;
  }
  const result: Point[] = [points[0] as Point];
  let i = 0;
  while (i < points.length - 4) {
    guard.step();
    const window = points.slice(i, i + 5);
    let intersection: Point | undefined;
    let hasObstruction = false;
    const patternFound = simplificationPattern(window);
    if (patternFound) {
      // The intersection of the first segment (p1→p2) and the fourth (p4→p5).
      intersection = findIntersectionPoint(window[0]!, window[1]!, window[3]!, window[4]!);
      hasObstruction =
        intersection === undefined ||
        replacementObstructed(
          g,
          edge,
          window,
          [i === 0, i + 4 === points.length - 1],
          intersection,
          guard
        );
    }
    if (patternFound && !hasObstruction) {
      // p1 → intersection → p5; p1 is in the result already.
      result.push(intersection as Point, window[4]!);
      i += 4;
      break; // One simplification per edge.
    }
    result.push(window[1]!);
    i++;
  }
  for (let j = i + 1; j < points.length; j++) {
    guard.step();
    result.push(points[j] as Point);
  }
  return result;
}

/**
 * Go's `findIntersectionPoint`: where the line p1→p2 meets p3→p4, for one horizontal and one
 * vertical segment; `undefined` otherwise.
 */
export function findIntersectionPoint(
  p1: Point,
  p2: Point,
  p3: Point,
  p4: Point
): Point | undefined {
  if (isHorizontalSegment(p1, p2) && isVerticalSegment(p3, p4)) return { x: p4.x, y: p1.y };
  if (isVerticalSegment(p1, p2) && isHorizontalSegment(p3, p4)) return { x: p1.x, y: p4.y };
  return undefined;
}

/** Go's `isHorizontalSegment`. */
export function isHorizontalSegment(p1: Point, p2: Point): boolean {
  return p1.y === p2.y;
}

/** Go's `isVerticalSegment`. */
export function isVerticalSegment(p1: Point, p2: Point): boolean {
  return p1.x === p2.x;
}

/**
 * Go's `sameRouteDirection`: a→b and c→d point the same way, signed. A zero-length
 * replacement cannot keep a port approach.
 */
export function sameRouteDirection(a: Point, b: Point, c: Point, d: Point): boolean {
  return (
    (b.x - a.x) * (d.x - c.x) + (b.y - a.y) * (d.y - c.y) > 0 &&
    (b.x - a.x) * (d.y - c.y) === (b.y - a.y) * (d.x - c.x)
  );
}

/**
 * Go's `lineIntersectsUnrelatedNode`: p1→p2 enters the open interior of a node other than an
 * ancestor container of the edge's ends. Contact at an end is legal; entering an end's node
 * from its far side is not.
 */
export function lineIntersectsUnrelatedNode(
  g: Graph,
  edge: Edge,
  p1: Point,
  p2: Point,
  guard: RouteWorkGuard
): boolean {
  for (const node of g.nodes) {
    guard.step();
    if (node.topLeft === undefined || node.width <= 0 || node.height <= 0) continue;
    if (
      node !== edge.from &&
      node !== edge.to &&
      (isDescendantOf(edge.from, node) || isDescendantOf(edge.to, node))
    ) {
      continue;
    }
    if (orthogonalSegmentEntersNode(node, p1, p2)) return true;
  }
  return false;
}

/**
 * Go's `orthogonalSegmentEntersNode`: an axis-parallel segment enters the node's interior,
 * shrunk by 1e-6; any other segment counts as entering.
 */
export function orthogonalSegmentEntersNode(node: Node, a: Point, b: Point): boolean {
  const epsilon = 1e-6;
  const topLeft = node.topLeft as Point;
  const left = topLeft.x + epsilon;
  const right = topLeft.x + node.width - epsilon;
  const top = topLeft.y + epsilon;
  const bottom = topLeft.y + node.height - epsilon;
  if (a.y === b.y) {
    return top < a.y && a.y < bottom && Math.min(a.x, b.x) < right && Math.max(a.x, b.x) > left;
  }
  if (a.x === b.x) {
    return left < a.x && a.x < right && Math.min(a.y, b.y) < bottom && Math.max(a.y, b.y) > top;
  }
  return true;
}

/** Go's `lineIntersectsOtherEdges`: p1→p2 meets a segment of another edge's route. */
function lineIntersectsOtherEdges(
  g: Graph,
  currentEdge: Edge,
  p1: Point,
  p2: Point,
  guard: RouteWorkGuard
): boolean {
  for (const edge of g.edges) {
    guard.step();
    if (edge === currentEdge || edge.points.length < 2) continue;
    for (let i = 0; i < edge.points.length - 1; i++) {
      guard.step();
      if (intersects(p1, p2, edge.points[i] as Point, edge.points[i + 1] as Point)) return true;
    }
  }
  return false;
}
