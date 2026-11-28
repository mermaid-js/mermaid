// Ported from d2 d2layouts/d2talalayout/internal/routing/slingshot.go (d2 411e9ce52): rule-based
// L and S routes between diagonal nodes, tried before the search (a gravity assist: the route
// launches from the source, turns round an anchor and lands on the target). This file holds
// the flight rules, the route checkers and `slingshot`; the L and S searches are in
// slingshot-routes.ts.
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
import type { Point } from '../geo/point.ts';
import { euclideanDistance } from '../geo/route.ts';
import { positionArrowheadLabel } from '../labeling/arrowhead.ts';
import type { PositionedArrowheadLabel } from '../labeling/arrowhead.ts';
import { hasTableColumn, isBetweenTableColumns, isDirected } from '../layoutgraph/edge-arrows.ts';
import type { Edge } from '../layoutgraph/edge.ts';
import { compareEntityIds } from '../layoutgraph/id.ts';
import type { Node } from '../layoutgraph/node.ts';
import { adjacent, orientation } from '../layoutgraph/node-geometry.ts';
import { routeIntersectsNodeGuarded } from './cluster-route-guard.ts';
import { findOverlappingRoutes } from './ovg-edge-router-routes.ts';
import type { OVGEdgeRouter } from './ovg-edge-router.ts';
import { newOVGEdge } from './ovg-edge.ts';
import { adjacentOVGNode, hasPortDirection } from './ovg-node.ts';
import type { OVGNode } from './ovg-node.ts';
import { hasOpposingSegment } from './route-directions.ts';
import { findLShapedRoute, findSShapedRoute } from './slingshot-routes.ts';
import {
  edgeCanOverlapEdgesGuarded,
  filterEdgeAncestorsGuarded,
  positionedArrowheadLabelCostGuarded,
} from './standalone-route-guard.ts';
import type { FoundRoute } from './ovg-edge-router-search.ts';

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
  const [vSource, vTarget, hSource, hTarget] = LAUNCH_SPACES.get(o) ?? [[], [], [], []];
  let vertical = 0;
  let horizontal = 0;
  for (const e of gSource.edges) {
    const adj = adjacent(gSource, e);
    if (adj === gTarget) continue;
    const at = orientation(adj, gSource);
    if (at === Orientation.NONE) continue;
    if (vSource?.includes(at) === true) vertical++;
    if (hSource?.includes(at) === true) horizontal++;
  }
  for (const e of gTarget.edges) {
    const adj = adjacent(gTarget, e);
    if (adj === gSource) continue;
    const at = orientation(adj, gTarget);
    if (at === Orientation.NONE) continue;
    if (vTarget?.includes(at) === true) vertical++;
    else if (hTarget?.includes(at) === true) horizontal++;
  }
  if (vertical === horizontal) {
    return { preferred: compareEntityIds(gSource.id, gTarget.id) < 0, isStrong: false };
  }
  return { preferred: vertical < horizontal, isStrong: true };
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
  const f = from.point;
  const t = to.point;
  let curr = from;
  for (;;) {
    router.work.step();
    const prev = curr;
    for (const edge of curr.edges ?? []) {
      router.work.step();
      const adj = adjacentOVGNode(curr, edge);
      const c = curr.point;
      const a = adj.point;
      let onPath = false;
      if (f.x === t.x && a.x === c.x) onPath = (f.y < t.y && c.y < a.y) || (f.y > t.y && c.y > a.y);
      else if (f.y === t.y && a.y === c.y) {
        onPath = (f.x < t.x && c.x < a.x) || (f.x > t.x && c.x > a.x);
      }
      if (onPath) {
        curr = adj;
        break;
      }
    }
    if (curr === prev) return undefined;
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
