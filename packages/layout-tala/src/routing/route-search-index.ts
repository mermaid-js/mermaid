// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/routing/route_search_index.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/routing/route_search_index.go (d2 411e9ce52):
// route search's lookups, by point class and by edge position instead of map keys
// (`ovgPointClasses`, `pointClassesFor`, `routesAtNode`, `addRouteAtPoint`, `markNearbyEdge`,
// `isNearbyEdge`, `addOverlappingRoute`, `overlappingRoutesOf`). Anything without a class or a
// position falls back to the maps, so every answer, and the order of every route list, is the
// map's. `ovgEdgeSlot` is in ovg-crossing-index.ts (#1474).

import type { Point } from '../geo/point.ts';
import { PointMap } from './ovg.ts';
import type { OVG } from './ovg.ts';
import { ovgEdgeSlot } from './ovg-crossing-index.ts';
import type { OVGRouterShared } from './ovg-crossing-index.ts';
import type { OVGEdge } from './ovg-edge.ts';
import type { OVGNode } from './ovg-node.ts';
import type { Route } from './route.ts';

/** Go's `ovgPointClasses`: one number for each distinct point of an OVG's nodes. */
export interface OVGPointClasses {
  readonly ovg: OVG;
  readonly nodes: readonly OVGNode[];
  readonly nodeClass: readonly number[];
  readonly classOf: PointMap<number>;
  readonly count: number;
}

/** Go's `newOVGPointClasses`. */
export function newOVGPointClasses(ovg: OVG): OVGPointClasses {
  const classOf = new PointMap<number>();
  const nodeClass: number[] = [];
  let count = 0;
  for (const node of ovg.nodes) {
    let pointClass = classOf.get(node.point);
    if (pointClass === undefined) {
      pointClass = count++;
      classOf.set(node.point, pointClass);
    }
    nodeClass.push(pointClass);
  }
  return { ovg, nodes: ovg.nodes, nodeClass, classOf, count };
}

/** Go's `pointClassesFor`: the classes of `ovg`, shared by the routers of one OVG. */
export function pointClassesFor(ovg: OVG, shared: OVGRouterShared | undefined): OVGPointClasses {
  const known = shared?.classes;
  if (known !== undefined && known.ovg === ovg && known.nodes.length === ovg.nodes.length) {
    return known;
  }
  const classes = newOVGPointClasses(ovg);
  if (shared !== undefined) shared.classes = classes;
  return classes;
}

/** Go's `classOfPoint`: -1 where no OVG node is. */
export function classOfPoint(classes: OVGPointClasses, point: Point): number {
  return classes.classOf.get(point) ?? -1;
}

/** Go's `classOfNode`: without the map when `node` is the OVG node at its index. */
export function classOfNode(classes: OVGPointClasses, node: OVGNode): number {
  const i = node.index;
  if (i >= 0 && i < classes.nodes.length && classes.nodes[i] === node) {
    return classes.nodeClass[i] as number;
  }
  return classOfPoint(classes, node.point);
}

/** Go's `routeEdgeNearby` and `routeEdgeOverlapped` flags. */
const ROUTE_EDGE_NEARBY = 1;
const ROUTE_EDGE_OVERLAPPED = 2;

/**
 * What a router knows of where its routes are: Go's `classSlot`, `classRoutes`,
 * `pointToRoute`, `edgeFlags`, `hasNearbyEdge` and `overlappingRoutes`. `edges` is the edge
 * list of the router's crossing index, as it was when the router was made: an edge added to
 * the OVG later has no slot (Go's slot -1), and the maps answer for it.
 */
export class RouteSearchIndex {
  private readonly classSlot: number[];
  private readonly classRoutes: Route[][] = [];
  private readonly pointToRoute = new PointMap<Route[]>();
  private readonly edgeFlags: Uint8Array;
  private readonly hasNearbyEdge = new Set<OVGEdge>();
  private readonly overlappingRoutes = new Map<OVGEdge, Route[]>();

  constructor(
    readonly classes: OVGPointClasses,
    private readonly edges: readonly OVGEdge[]
  ) {
    this.classSlot = Array.from({ length: classes.count }, () => 0);
    this.edgeFlags = new Uint8Array(edges.length);
  }

  /** Go's `routesAtClass`. */
  private routesAtClass(pointClass: number): readonly Route[] {
    const slot = this.classSlot[pointClass] as number;
    return slot === 0 ? [] : (this.classRoutes[slot - 1] as Route[]);
  }

  /** Go's `routesAtNode`: the routes through the node's point. */
  routesAtNode(node: OVGNode): readonly Route[] {
    const pointClass = classOfNode(this.classes, node);
    if (pointClass >= 0) return this.routesAtClass(pointClass);
    return this.pointToRoute.get(node.point) ?? [];
  }

  /** The routes at a point, by class or the map (Go's test helper `routesAtPoint`). */
  routesAtPoint(point: Point): readonly Route[] {
    const pointClass = classOfPoint(this.classes, point);
    if (pointClass >= 0) return this.routesAtClass(pointClass);
    return this.pointToRoute.get(point) ?? [];
  }

  /** Whether any route point is recorded (Go's test helper `hasPointRoutes`). */
  hasPointRoutes(): boolean {
    return this.classRoutes.length > 0 || this.pointToRoute.size > 0;
  }

  /** Go's `addRouteAtPoint`. */
  addRouteAtPoint(point: Point, route: Route): void {
    const pointClass = classOfPoint(this.classes, point);
    if (pointClass < 0) {
      const routes = this.pointToRoute.get(point);
      if (routes === undefined) this.pointToRoute.set(point, [route]);
      else routes.push(route);
      return;
    }
    let slot = this.classSlot[pointClass] as number;
    if (slot === 0) {
      this.classRoutes.push([]);
      slot = this.classRoutes.length;
      this.classSlot[pointClass] = slot;
    }
    (this.classRoutes[slot - 1] as Route[]).push(route);
  }

  private edgeSlot(edge: OVGEdge): number {
    return ovgEdgeSlot(this.edges, edge);
  }

  /** Go's `markNearbyEdge`. */
  markNearbyEdge(edge: OVGEdge): void {
    const slot = this.edgeSlot(edge);
    if (slot >= 0) this.edgeFlags[slot] = (this.edgeFlags[slot] as number) | ROUTE_EDGE_NEARBY;
    else this.hasNearbyEdge.add(edge);
  }

  /** Go's `isNearbyEdge`. */
  isNearbyEdge(edge: OVGEdge): boolean {
    const slot = this.edgeSlot(edge);
    if (slot >= 0) return ((this.edgeFlags[slot] as number) & ROUTE_EDGE_NEARBY) !== 0;
    return this.hasNearbyEdge.has(edge);
  }

  /** Go's `addOverlappingRoute`. */
  addOverlappingRoute(edge: OVGEdge, route: Route): void {
    const routes = this.overlappingRoutes.get(edge);
    if (routes === undefined) this.overlappingRoutes.set(edge, [route]);
    else routes.push(route);
    const slot = this.edgeSlot(edge);
    if (slot >= 0) {
      this.edgeFlags[slot] = (this.edgeFlags[slot] as number) | ROUTE_EDGE_OVERLAPPED;
    }
  }

  /** Go's `overlappingRoutesOf`. */
  overlappingRoutesOf(edge: OVGEdge): readonly Route[] {
    const slot = this.edgeSlot(edge);
    if (slot >= 0 && ((this.edgeFlags[slot] as number) & ROUTE_EDGE_OVERLAPPED) === 0) return [];
    return this.overlappingRoutes.get(edge) ?? [];
  }
}
