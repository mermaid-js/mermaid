// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/routing/slingshot.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/routing/slingshot.go (d2 411e9ce52): the flight
// rules of a slingshot (`launch`, `findLaunchings`, `findLandings`, `undershot`, `overshot`,
// `isOnFlightPlan`, `fillPathGuarded`), the route checkers (`RouteChecker`) and
// `arrowheadLabelOverlapPenalty`. See slingshot.ts.

import { isDiagonal } from '../geo/orientation-methods.ts';
import { Orientation } from '../geo/orientation.ts';
import type { Point } from '../geo/point.ts';
import { euclideanDistance } from '../geo/route.ts';
import { positionArrowheadLabel } from '../labeling/arrowhead.ts';
import type { PositionedArrowheadLabel } from '../labeling/arrowhead.ts';
import type { Edge } from '../layoutgraph/edge.ts';
import type { Node } from '../layoutgraph/node.ts';
import { routeIntersectsNodeGuarded } from './cluster-route-guard.ts';
import type { OVGEdgeRouter } from './ovg-edge-router.ts';
import { adjacentOVGNode, hasPortDirection } from './ovg-node.ts';
import type { OVGNode } from './ovg-node.ts';
import {
  filterEdgeAncestorsGuarded,
  positionedArrowheadLabelCostGuarded,
} from './standalone-route-guard.ts';

/**
 * Go's `launch`: the length of source-anchor-target, or 0 when a leg crosses a node. `gEdge`
 * is a scratch edge whose points are set to each leg.
 */
export function launch(
  router: OVGEdgeRouter,
  source: OVGNode,
  anchor: OVGNode,
  target: OVGNode,
  gEdge: Edge
): number {
  const nodes = router.ovg.nodesInsideBoundingBox;
  gEdge.points = [source.point, anchor.point];
  if (routeIntersectsNodeGuarded(nodes, gEdge, router.work)) return 0.0;
  gEdge.points = [target.point, anchor.point];
  if (routeIntersectsNodeGuarded(nodes, gEdge, router.work)) return 0.0;
  const s = source.point;
  const a = anchor.point;
  const t = target.point;
  return euclideanDistance(s.x, s.y, a.x, a.y) + euclideanDistance(t.x, t.y, a.x, a.y);
}

/** The side a launch leaves by (`launching`) or a landing enters by, for a diagonal. */
function flightSide(o: Orientation, isVerticalLaunch: boolean, launching: boolean): Orientation {
  if (!isDiagonal(o)) return Orientation.NONE;
  const top = o === Orientation.TopLeft || o === Orientation.TopRight;
  const left = o === Orientation.TopLeft || o === Orientation.BottomLeft;
  if (launching) {
    if (isVerticalLaunch) return top ? Orientation.Bottom : Orientation.Top;
    return left ? Orientation.Right : Orientation.Left;
  }
  if (isVerticalLaunch) return left ? Orientation.Left : Orientation.Right;
  return top ? Orientation.Top : Orientation.Bottom;
}

/** The distinct ports of `node` that serve `direction`. */
function portsServing(router: OVGEdgeRouter, node: Node, direction: Orientation): OVGNode[] {
  if (direction === Orientation.NONE) return [];
  const out: OVGNode[] = [];
  const seen = new Set<OVGNode>();
  for (const port of router.ovg.ports.get(node) ?? []) {
    if (seen.has(port)) continue;
    seen.add(port);
    if (hasPortDirection(port, node, direction)) out.push(port);
  }
  return out;
}

/** Go's `findLaunchings`: the source ports a launch can leave by. */
export function findLaunchings(
  router: OVGEdgeRouter,
  isVerticalLaunch: boolean,
  o: Orientation,
  gSource: Node
): OVGNode[] {
  return portsServing(router, gSource, flightSide(o, isVerticalLaunch, true));
}

/** Go's `findLandings`: the target ports a flight can land on. */
export function findLandings(
  router: OVGEdgeRouter,
  isVerticalLaunch: boolean,
  o: Orientation,
  gTarget: Node
): OVGNode[] {
  return portsServing(router, gTarget, flightSide(o, isVerticalLaunch, false));
}

function box(target: Node): { left: number; right: number; top: number; bottom: number } {
  const t = target.topLeft as Point;
  return { left: t.x, right: t.x + target.width, top: t.y, bottom: t.y + target.height };
}

/** Go's `undershot`: `n` has not reached the target's near side yet. */
export function undershot(
  n: OVGNode,
  target: Node,
  o: Orientation,
  isVerticalLaunch: boolean
): boolean {
  const b = box(target);
  const { x, y } = n.point;
  if (!isDiagonal(o)) return false;
  const down = o === Orientation.TopLeft || o === Orientation.TopRight;
  const rightward = o === Orientation.TopLeft || o === Orientation.BottomLeft;
  if (isVerticalLaunch) return down ? y < b.top : y > b.bottom;
  return rightward ? x < b.left : x > b.right;
}

/**
 * Go's `overshot`: `n` is past the target. An L route may go on until it is past the far side;
 * an S route is overshot on reaching the near side.
 */
export function overshot(
  n: OVGNode,
  target: Node,
  o: Orientation,
  isVerticalLaunch: boolean,
  forLRoute: boolean
): boolean {
  const b = box(target);
  const { x, y } = n.point;
  const down = o === Orientation.TopLeft || o === Orientation.TopRight;
  const rightward = o === Orientation.TopLeft || o === Orientation.BottomLeft;
  if (!isDiagonal(o)) return false;
  if (isVerticalLaunch) {
    if (down) return forLRoute ? y > b.bottom : y > b.top;
    return forLRoute ? y < b.top : y < b.bottom;
  }
  if (rightward) return forLRoute ? x > b.right : x > b.left;
  return forLRoute ? x < b.left : x < b.right;
}

/** Go's `isOnFlightPlan`: the hop from `prev` to `next` heads the way the flight goes. */
export function isOnFlightPlan(
  prev: OVGNode,
  next: OVGNode,
  o: Orientation,
  isVerticalLaunch: boolean
): boolean {
  if (!isDiagonal(o)) return false;
  const p = prev.point;
  const n = next.point;
  const down = o === Orientation.TopLeft || o === Orientation.TopRight;
  const rightward = o === Orientation.TopLeft || o === Orientation.BottomLeft;
  if (isVerticalLaunch) return n.x === p.x && (down ? n.y > p.y : n.y < p.y);
  return n.y === p.y && (rightward ? n.x > p.x : n.x < p.x);
}

/** The hop from `c` to `a` runs along the straight line from `f` to `t`, toward `t`. */
function alongLine(f: Point, t: Point, c: Point, a: Point): boolean {
  if (f.x === t.x && a.x === c.x) return (f.y < t.y && c.y < a.y) || (f.y > t.y && c.y > a.y);
  if (f.y === t.y && a.y === c.y) return (f.x < t.x && c.x < a.x) || (f.x > t.x && c.x > a.x);
  return false;
}

/** The first neighbour of `curr` along the line, a step for each edge tried. */
function nextAlong(router: OVGEdgeRouter, curr: OVGNode, f: Point, t: Point): OVGNode | undefined {
  for (const edge of curr.edges ?? []) {
    router.work.step();
    const adj = adjacentOVGNode(curr, edge);
    if (alongLine(f, t, curr.point, adj.point)) return adj;
  }
  return undefined;
}

/**
 * Go's `fillPathGuarded`: the OVG nodes along the straight line from `from` to `to`, `from`
 * included and `to` not; `undefined` when the line breaks off.
 */
export function fillPathGuarded(
  router: OVGEdgeRouter,
  from: OVGNode,
  to: OVGNode
): OVGNode[] | undefined {
  const out = [from];
  let curr = from;
  for (;;) {
    router.work.step();
    const next = nextAlong(router, curr, from.point, to.point);
    if (next === undefined) return undefined;
    curr = next;
    if (curr === to) return out;
    out.push(curr);
  }
}

/** Go's `RouteChecker`: a check of a hop, kept once computed. */
export class RouteChecker {
  private readonly mem = new Map<OVGNode, Map<OVGNode, boolean>>();

  /** Go's `newFallibleRouteChecker`. */
  constructor(private readonly compute: (from: OVGNode, to: OVGNode) => boolean) {}

  /** Go's `check`. */
  check(from: OVGNode, to: OVGNode): boolean {
    const known = this.mem.get(from)?.get(to);
    if (known !== undefined) return known;
    let row = this.mem.get(from);
    if (row === undefined) {
      row = new Map();
      this.mem.set(from, row);
    }
    const result = this.compute(from, to);
    row.set(to, result);
    return result;
  }
}

/**
 * Go's `arrowheadLabelOverlapPenalty`: what the edge's arrowhead labels cost on `route`
 * (its ports and the nodes between).
 */
export function arrowheadLabelOverlapPenalty(
  router: OVGEdgeRouter,
  gEdge: Edge,
  route: readonly OVGNode[]
): number {
  if (gEdge.sourceArrowheadLabel === undefined && gEdge.targetArrowheadLabel === undefined) {
    return 0;
  }
  const routePoints: Point[] = [];
  for (let i = 1; i < route.length - 1; i++) {
    router.work.step();
    routePoints.push((route[i] as OVGNode).point);
  }
  const nonAncestors = filterEdgeAncestorsGuarded(gEdge, router.graph.nodes, router.work);
  let penalty = 0;
  for (const isTarget of [false, true]) {
    const label = isTarget ? gEdge.targetArrowheadLabel : gEdge.sourceArrowheadLabel;
    if (label === undefined) continue;
    const positioned = positionArrowheadLabel(gEdge, isTarget, routePoints);
    penalty += positionedArrowheadLabelCostGuarded(
      positioned as PositionedArrowheadLabel,
      nonAncestors,
      router.positionedLabels,
      router.routes,
      undefined,
      router.work
    );
  }
  return penalty;
}

/** The checkers a slingshot shares between its L and S tries. */
export interface RouteCheckers {
  /** The hop shares a route it may not share. */
  readonly occupied: RouteChecker;
  /** The hop crosses a route. */
  readonly crossed: RouteChecker;
}
