// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/routing/slingshot.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/routing/slingshot.go (d2 411e9ce52): the L and
// S searches of a slingshot (`findLShapedRoute`, `findSShapedRoute`). See slingshot.ts.

import { getOpposite } from '../geo/orientation-methods.ts';
import type { Orientation } from '../geo/orientation.ts';
import { euclideanDistance } from '../geo/route.ts';
import { hasTableColumn } from '../layoutgraph/edge-arrows.ts';
import { newEdge } from '../layoutgraph/edge.ts';
import type { Edge } from '../layoutgraph/edge.ts';
import type { Node } from '../layoutgraph/node.ts';
import { sortStableFunc } from '../xsort/xsort.ts';
import { routeIntersectsNodeGuarded } from './cluster-route-guard.ts';
import type { FoundRoute } from './ovg-edge-router-search.ts';
import { tablePorts } from './ovg-edge-router-ports.ts';
import type { OVGEdgeRouter } from './ovg-edge-router.ts';
import { nonNilEquals } from './ovg-edge.ts';
import { adjacentOVGNode } from './ovg-node.ts';
import type { OVGNode } from './ovg-node.ts';
import type { Route } from './route.ts';
import {
  arrowheadLabelOverlapPenalty,
  fillPathGuarded,
  findLandings,
  findLaunchings,
  isOnFlightPlan,
  launch,
  overshot,
  undershot,
} from './slingshot-flight.ts';
import type { RouteCheckers } from './slingshot-flight.ts';
import { idealTurnAxes } from './turns.ts';

/** What both searches of one slingshot share. */
export interface Flight {
  /** The launches to try, vertical (`true`) or horizontal, preferred first. */
  readonly order: readonly boolean[];
  readonly preferred: boolean;
  readonly isStrong: boolean;
  readonly gEdge: Edge;
  readonly orientation: Orientation;
  readonly checkers: RouteCheckers;
}

/** The best path so far. */
interface Best {
  nodes: OVGNode[];
  distance: number;
}

/** The source and target ports of one launch direction; `undefined` when it cannot be. */
function flightPorts(
  router: OVGEdgeRouter,
  f: Flight,
  isVerticalLaunch: boolean,
  landVertically: boolean
): { sourcePorts: OVGNode[]; targetPorts: OVGNode[] } | undefined {
  const { gEdge, orientation: o } = f;
  const gSource = gEdge.from;
  const gTarget = gEdge.to;
  // A column leaves by its side: a vertical launch cannot happen.
  if (isVerticalLaunch && gEdge.fromTableColumnIndex !== undefined) return undefined;
  let sourcePorts: OVGNode[] = [];
  let targetPorts: OVGNode[] = [];
  if (gEdge.fromTableColumnIndex === undefined) {
    router.work.add(router.ovg.ports.get(gSource)?.length ?? 0);
    sourcePorts = findLaunchings(router, isVerticalLaunch, o, gSource);
  }
  if (gEdge.toTableColumnIndex === undefined) {
    router.work.add(router.ovg.ports.get(gTarget)?.length ?? 0);
    targetPorts = findLandings(router, landVertically, o, gTarget);
  }
  if (hasTableColumn(gEdge)) {
    const ports = tablePorts(router, gEdge, gSource, gTarget, true);
    sourcePorts.push(...(ports.sourcePorts ?? []));
    targetPorts.push(...(ports.targetPorts ?? []));
  }
  return { sourcePorts, targetPorts };
}

/** The next node on the flight plan from `curr`, a step for each edge tried. */
function nextOnPlan(
  router: OVGEdgeRouter,
  curr: OVGNode,
  o: Orientation,
  isVerticalLaunch: boolean
): OVGNode | undefined {
  for (const e of curr.edges ?? []) {
    router.work.step();
    const adj = adjacentOVGNode(curr, e);
    if (isOnFlightPlan(curr, adj, o, isVerticalLaunch)) return adj;
  }
  return undefined;
}

/** Half a crossing for a launch against a strong preference. */
function preferenceCost(router: OVGEdgeRouter, f: Flight, isVerticalLaunch: boolean): number {
  if (!f.isStrong || f.preferred === isVerticalLaunch) return 0;
  return router.crossingCost / 2.0;
}

/** No hop of `p` but the last shares a route it may not. */
function sharesBadly(router: OVGEdgeRouter, f: Flight, p: readonly OVGNode[]): boolean {
  for (let i = 0; i < p.length - 2; i++) {
    router.work.step();
    if (f.checkers.occupied.check(p[i] as OVGNode, p[i + 1] as OVGNode)) return true;
  }
  return false;
}

/** A route with the same ports and the same points between them exists already. */
function duplicatesRoute(
  router: OVGEdgeRouter,
  routes: readonly Route[],
  path: readonly OVGNode[],
  sPort: OVGNode,
  tPort: OVGNode
): boolean {
  for (const r of routes) {
    router.work.step();
    if (
      !nonNilEquals(r.fromPort, sPort.point) ||
      !nonNilEquals(r.toPort, tPort.point) ||
      r.ovgNodes.length !== path.length
    ) {
      continue;
    }
    let isDuplicate = true;
    for (let i = 2; i < path.length - 2; i++) {
      router.work.step();
      if (!nonNilEquals((r.ovgNodes[i] as OVGNode).point, (path[i] as OVGNode).point)) {
        isDuplicate = false;
        break;
      }
    }
    if (isDuplicate) return true;
  }
  return false;
}

/** The path of an L route through `anchor`, or `undefined` when it breaks or shares badly. */
function lPath(
  router: OVGEdgeRouter,
  f: Flight,
  sPort: OVGNode,
  anchor: OVGNode,
  tPort: OVGNode
): OVGNode[] | undefined {
  const source = router.ovg.centers.get(f.gEdge.from) as OVGNode;
  const target = router.ovg.centers.get(f.gEdge.to) as OVGNode;
  const first = fillPathGuarded(router, sPort, anchor);
  if (first === undefined) return undefined;
  const second = fillPathGuarded(router, anchor, tPort);
  if (second === undefined) return undefined;
  second.push(tPort);
  // The launch to the anchor is checked already.
  if (sharesBadly(router, f, second)) return undefined;
  return [source, ...first, ...second, target];
}

/** One leg of an L flight: its port, its anchor and its direction. */
interface Leg {
  readonly sPort: OVGNode;
  readonly anchor: OVGNode;
  readonly isVerticalLaunch: boolean;
}

/** The cost of landing on `tPort` before the path is filled, or `undefined` when it cannot. */
function landingCost(
  router: OVGEdgeRouter,
  f: Flight,
  leg: Leg,
  tPort: OVGNode,
  gEdgeCopy: Edge
): number | undefined {
  const { sPort, anchor, isVerticalLaunch } = leg;
  const aligned = isVerticalLaunch
    ? anchor.point.y === tPort.point.y
    : anchor.point.x === tPort.point.x;
  if (!aligned) return undefined;
  let d = launch(router, sPort, anchor, tPort, gEdgeCopy);
  if (d === 0.0) return undefined;
  if (f.checkers.crossed.check(sPort, anchor)) d += router.crossingCost;
  if (f.checkers.crossed.check(anchor, tPort)) d += router.crossingCost;
  return d + preferenceCost(router, f, isVerticalLaunch);
}

/** Tries the landings from `anchor`, keeping the best L route in `best`. */
function tryLandings(
  router: OVGEdgeRouter,
  f: Flight,
  leg: Leg,
  targetPorts: readonly OVGNode[],
  best: Best
): void {
  const gEdgeCopy = newEdge(f.gEdge.from, f.gEdge.to);
  for (const tPort of targetPorts) {
    router.work.step();
    const d = landingCost(router, f, leg, tPort, gEdgeCopy);
    if (d === undefined || !(d < best.distance)) continue;
    const path = lPath(router, f, leg.sPort, leg.anchor, tPort);
    if (path === undefined) continue;
    // Even where sharing is fine, the very same route is not wanted twice.
    if (duplicatesRoute(router, router.routes, path, leg.sPort, tPort)) continue;
    keepIfBetter(best, d + arrowheadLabelOverlapPenalty(router, f.gEdge, path), path);
  }
}

/** Keeps `path` if it is cheaper than the best so far. */
function keepIfBetter(best: Best, d: number, path: OVGNode[]): void {
  if (d < best.distance) {
    best.distance = d;
    best.nodes = path;
  }
}

/** Flies from one source port along the launch, trying the landings at each anchor. */
function flyL(
  router: OVGEdgeRouter,
  f: Flight,
  sPort: OVGNode,
  isVerticalLaunch: boolean,
  targetPorts: readonly OVGNode[],
  best: Best
): void {
  const gTarget = f.gEdge.to;
  let curr = sPort;
  for (;;) {
    router.work.step();
    const next = nextOnPlan(router, curr, f.orientation, isVerticalLaunch);
    if (next === undefined || overshot(next, gTarget, f.orientation, isVerticalLaunch, true)) {
      return;
    }
    if (f.checkers.occupied.check(curr, next)) return;
    curr = next;
    if (undershot(next, gTarget, f.orientation, isVerticalLaunch)) continue;
    tryLandings(router, f, { sPort, anchor: next, isVerticalLaunch }, targetPorts, best);
  }
}

/**
 * Go's `findLShapedRoute`: the cheapest route with one turn, from a launching port to a landing
 * port; an infinite distance when there is none. Go passes it the router's routes, against
 * which it checks for duplicates.
 */
export function findLShapedRoute(router: OVGEdgeRouter, f: Flight): FoundRoute {
  router.work.step();
  const best: Best = { nodes: [], distance: Infinity };
  for (const isVerticalLaunch of f.order) {
    router.work.step();
    const ports = flightPorts(router, f, isVerticalLaunch, isVerticalLaunch);
    if (ports === undefined) continue;
    for (const sPort of ports.sourcePorts) {
      router.work.step();
      flyL(router, f, sPort, isVerticalLaunch, ports.targetPorts, best);
    }
  }
  return best;
}

/**
 * The anchors a flight passes from each of `ports` until it overshoots `toward` or meets a
 * route it may not share, with the port each was reached from (the last one).
 */
function anchorsFrom(
  router: OVGEdgeRouter,
  f: Flight,
  ports: readonly OVGNode[],
  o: Orientation,
  toward: Node,
  isVerticalLaunch: boolean
): { order: OVGNode[]; portOf: Map<OVGNode, OVGNode> } {
  const order: OVGNode[] = [];
  const portOf = new Map<OVGNode, OVGNode>();
  for (const port of ports) {
    router.work.step();
    let curr = port;
    for (;;) {
      router.work.step();
      const next = nextOnPlan(router, curr, o, isVerticalLaunch);
      if (next === undefined || overshot(next, toward, o, isVerticalLaunch, false)) break;
      if (f.checkers.occupied.check(curr, next)) break;
      portOf.set(next, port);
      order.push(next);
      curr = next;
    }
  }
  return { order, portOf };
}

/** The length and crossings of the three legs, or `undefined` when one crosses a node. */
function sLegsCost(router: OVGEdgeRouter, f: Flight, legs: readonly [OVGNode, OVGNode][]) {
  const nodes = router.ovg.nodesInsideBoundingBox;
  const gEdgeCopy = newEdge(f.gEdge.from, f.gEdge.to);
  let d = 0.0;
  for (const [a, b] of legs) {
    router.work.step();
    gEdgeCopy.points = [a.point, b.point];
    if (routeIntersectsNodeGuarded(nodes, gEdgeCopy, router.work)) return undefined;
    d += euclideanDistance(a.point.x, a.point.y, b.point.x, b.point.y);
    if (f.checkers.crossed.check(a, b)) d += router.crossingCost;
  }
  return d;
}

/** The path of an S route, or `undefined` when it breaks or shares badly. */
function sPath(
  router: OVGEdgeRouter,
  f: Flight,
  ends: { sPort: OVGNode; sAnchor: OVGNode; tAnchor: OVGNode; tPort: OVGNode }
): OVGNode[] | undefined {
  const { sPort, sAnchor, tAnchor, tPort } = ends;
  const first = fillPathGuarded(router, sPort, sAnchor);
  if (first === undefined) return undefined;
  const middle = fillPathGuarded(router, sAnchor, tAnchor);
  if (middle === undefined) return undefined;
  // The end is added for the share check only; the legs to the anchors are checked already.
  middle.push(tAnchor);
  if (sharesBadly(router, f, middle)) return undefined;
  const last = fillPathGuarded(router, tAnchor, tPort);
  if (last === undefined) return undefined;
  const source = router.ovg.centers.get(f.gEdge.from) as OVGNode;
  const target = router.ovg.centers.get(f.gEdge.to) as OVGNode;
  return [source, ...first, ...middle.slice(0, -1), ...last, tPort, target];
}

/** The source anchors, nearest the midline first. */
function sortAnchors(
  router: OVGEdgeRouter,
  f: Flight,
  anchors: OVGNode[],
  isVerticalLaunch: boolean
): void {
  const axes = idealTurnAxes(f.gEdge.from, f.gEdge.to);
  router.work.reserveSort(anchors.length);
  const key = (n: OVGNode): number =>
    isVerticalLaunch
      ? Math.abs(n.point.y - (axes[1]?.val as number))
      : Math.abs(n.point.x - (axes[0]?.val as number));
  sortStableFunc(anchors, (a, b) => {
    const da = key(a);
    const db = key(b);
    if (da < db) return -1;
    if (db < da) return 1;
    return 0;
  });
}

/** The target anchors by their line: only aligned anchors make the middle leg. */
function anchorsByLine(
  router: OVGEdgeRouter,
  anchors: readonly OVGNode[],
  isVerticalLaunch: boolean
): Map<number, OVGNode[]> {
  const byAxis = new Map<number, OVGNode[]>();
  for (const n of anchors) {
    router.work.step();
    const axis = isVerticalLaunch ? n.point.y : n.point.x;
    const line = byAxis.get(axis);
    if (line === undefined) byAxis.set(axis, [n]);
    else line.push(n);
  }
  return byAxis;
}

/** One launch direction of the S search. */
function flyS(router: OVGEdgeRouter, f: Flight, isVerticalLaunch: boolean, best: Best): void {
  const ports = flightPorts(router, f, isVerticalLaunch, !isVerticalLaunch);
  if (ports === undefined) return;
  const o = f.orientation;
  const sources = anchorsFrom(router, f, ports.sourcePorts, o, f.gEdge.to, isVerticalLaunch);
  const back = getOpposite(o);
  const targets = anchorsFrom(router, f, ports.targetPorts, back, f.gEdge.from, isVerticalLaunch);
  sortAnchors(router, f, sources.order, isVerticalLaunch);
  const targetByAxis = anchorsByLine(router, targets.order, isVerticalLaunch);
  for (const sAnchor of sources.order) {
    router.work.step();
    const sPort = sources.portOf.get(sAnchor) as OVGNode;
    const axis = isVerticalLaunch ? sAnchor.point.y : sAnchor.point.x;
    for (const tAnchor of targetByAxis.get(axis) ?? []) {
      router.work.step();
      const tPort = targets.portOf.get(tAnchor) as OVGNode;
      tryAnchors(router, f, { sPort, sAnchor, tAnchor, tPort }, isVerticalLaunch, best);
    }
  }
}

/** Tries the S route through one pair of aligned anchors, keeping it in `best` if cheaper. */
function tryAnchors(
  router: OVGEdgeRouter,
  f: Flight,
  ends: { sPort: OVGNode; sAnchor: OVGNode; tAnchor: OVGNode; tPort: OVGNode },
  isVerticalLaunch: boolean,
  best: Best
): void {
  const { sPort, sAnchor, tAnchor, tPort } = ends;
  const legs: [OVGNode, OVGNode][] = [
    [sPort, sAnchor],
    [sAnchor, tAnchor],
    [tAnchor, tPort],
  ];
  let d = sLegsCost(router, f, legs);
  if (d === undefined) return;
  d += preferenceCost(router, f, isVerticalLaunch);
  if (!(d < best.distance)) return;
  const path = sPath(router, f, ends);
  if (path === undefined) return;
  keepIfBetter(best, d + arrowheadLabelOverlapPenalty(router, f.gEdge, path), path);
}

/**
 * Go's `findSShapedRoute`: the cheapest route with two turns, through a source anchor and a
 * target anchor on one line; two turns are added to its distance. Infinite when there is none.
 */
export function findSShapedRoute(router: OVGEdgeRouter, f: Flight): FoundRoute {
  router.work.step();
  const best: Best = { nodes: [], distance: Infinity };
  for (const isVerticalLaunch of f.order) {
    router.work.step();
    flyS(router, f, isVerticalLaunch, best);
  }
  if (best.distance !== Infinity) best.distance += router.turnCost * 2;
  return best;
}
