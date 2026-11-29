// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/routing/ovg.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/routing/ovg.go (d2 411e9ce52): the OVG record
// and its primitives, `NewOVG`, `newBuildOVG`, `AddNodeUnchecked`, `AddNode`, `Connect`,
// `removeIsolatedNodes` and `reindexOccupiedPoints`. The build is in ovg-build.ts, its points
// in ovg-points.ts, ovg-edge-points.ts and ovg-boundaries.ts, the sweeps and merges in
// ovg-connect.ts and the JSON form in ovg-json.ts.
//
// Go carves nodes and edges from chunks (`edgeSlab`, `nodeSlab`, `edgeListSlab`) to save
// allocations; that changes nothing that can be observed, so the port allocates each one.

import { euclideanDistance } from '../geo/route.ts';
import type { Point } from '../geo/point.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import type { Node } from '../layoutgraph/node.ts';
import type { OVGBuildGuard } from './ovg-resource.ts';
import { isHorizontalEdge, isVerticalEdge } from './ovg-edge.ts';
import type { OVGEdge } from './ovg-edge.ts';
import { addOVGNodeEdge, isPort } from './ovg-node.ts';
import type { OVGNode } from './ovg-node.ts';

/**
 * Go's `map[geo.Point]V`: a map keyed by a point's value. Go compares floats with `==`, so
 * -0 and +0 are one key, as they are in a JavaScript `Map`. (A NaN key is never found in Go
 * and is one key here; TALA's coordinates are never NaN.)
 */
export class PointMap<V> {
  private readonly byX = new Map<number, Map<number, V>>();
  private count = 0;

  get(point: Point): V | undefined {
    return this.byX.get(point.x)?.get(point.y);
  }

  set(point: Point, value: V): void {
    let column = this.byX.get(point.x);
    if (column === undefined) {
      column = new Map();
      this.byX.set(point.x, column);
    }
    if (!column.has(point.y)) this.count++;
    column.set(point.y, value);
  }

  /** Go's `len` of the map (#1475). */
  get size(): number {
    return this.count;
  }
}

/**
 * Go's `map[float64]struct{}`: a set of coordinates. A Go map stores the key again on every
 * assignment of a float key, so it keeps the last value: `m[-0]; m[+0]` holds +0 and
 * `m[+0]; m[-0]` holds -0 (a JavaScript `Set` always holds +0).
 */
export class FloatSet {
  private readonly values = new Map<number, number>();

  add(value: number): void {
    this.values.set(value, value);
  }

  get size(): number {
    return this.values.size;
  }

  /** The values, in no particular order (Go's map order is random too). */
  toArray(): number[] {
    return [...this.values.values()];
  }
}

/** Go's `fixedOverlapsCacheEntry`. */
export interface FixedOverlapsCacheEntry {
  graph: Graph;
  nodes: readonly Node[];
  overlaps: ReadonlySet<Node>;
}

/** Go's `OVG`: the orthogonal visibility graph that routes are searched on. */
export interface OVG {
  /** The graph nodes the OVG routes around: the subgraph's and the nearby ones. */
  nodesInsideBoundingBox: Node[];
  nodes: OVGNode[];
  occupiedPoints: PointMap<OVGNode>;
  edges: OVGEdge[];
  /** The vertical edges by x. */
  verticalEdges: Map<number, OVGEdge[]>;
  /** The horizontal edges by y. */
  horizontalEdges: Map<number, OVGEdge[]>;
  ports: Map<Node, OVGNode[]>;
  centers: Map<Node, OVGNode>;
  fixedOverlapsCache: FixedOverlapsCacheEntry[];
  buildGuard: OVGBuildGuard | undefined;
}

/** Go's `NewOVG`. */
export function newOVG(nodesInsideBoundingBox: Node[]): OVG {
  return {
    nodesInsideBoundingBox,
    nodes: [],
    occupiedPoints: new PointMap(),
    edges: [],
    verticalEdges: new Map(),
    horizontalEdges: new Map(),
    ports: new Map(),
    centers: new Map(),
    fixedOverlapsCache: [],
    buildGuard: undefined,
  };
}

/** Go's `newBuildOVG`. */
export function newBuildOVG(nodesInsideBoundingBox: Node[], guard: OVGBuildGuard): OVG {
  const ovg = newOVG(nodesInsideBoundingBox);
  ovg.buildGuard = guard;
  return ovg;
}

/** Go's `(*OVG).AddNodeUnchecked`: adds the node; the last node at a point owns it. */
export function addOVGNodeUnchecked(ovg: OVG, node: OVGNode): void {
  ovg.nodes.push(node);
  ovg.occupiedPoints.set(node.point, node);
}

/** Go's `(*OVG).AddNode`: adds the node, or returns the node already at its point. */
export function addOVGNode(ovg: OVG, node: OVGNode): OVGNode {
  const occupant = ovg.occupiedPoints.get(node.point);
  if (occupant !== undefined) return occupant;
  addOVGNodeUnchecked(ovg, node);
  return node;
}

/**
 * Go's `(*OVG).Connect`: joins the two nodes. A node center joins only ports, and the result
 * is then `undefined`.
 */
export function connectOVG(ovg: OVG, nodeA: OVGNode, nodeB: OVGNode): OVGEdge | undefined {
  if ((nodeA.isNodeCenter && !isPort(nodeB)) || (nodeB.isNodeCenter && !isPort(nodeA))) {
    return undefined;
  }
  const edge: OVGEdge = { from: nodeA, to: nodeB, distance: 0, index: ovg.edges.length };
  ovg.edges.push(edge);
  addOVGNodeEdge(nodeA, edge);
  addOVGNodeEdge(nodeB, edge);
  if (isVerticalEdge(edge)) appendTo(ovg.verticalEdges, nodeA.point.x, edge);
  else if (isHorizontalEdge(edge)) appendTo(ovg.horizontalEdges, nodeA.point.y, edge);
  // OVG nodes never move, so the length is fixed here for route search.
  edge.distance = euclideanDistance(nodeA.point.x, nodeA.point.y, nodeB.point.x, nodeB.point.y);
  return edge;
}

/** Go's `m[key] = append(m[key], value)`. */
export function appendTo<K, V>(map: Map<K, V[]>, key: K, value: V): void {
  const list = map.get(key);
  if (list === undefined) map.set(key, [value]);
  else list.push(value);
}

/** Go's `(*OVG).removeIsolatedNodes`: drops the nodes without edges, keeping the order. */
export function removeIsolatedNodes(ovg: OVG, guard: OVGBuildGuard): void {
  // Every node is charged first, as Go does, so a limit leaves the nodes untouched.
  guard.stepN(ovg.nodes.length);
  ovg.nodes = ovg.nodes.filter((n) => n.edges !== undefined && n.edges.length > 0);
}

/** Go's `(*OVG).reindexOccupiedPoints`: the points again, after the nodes moved. */
export function reindexOccupiedPoints(ovg: OVG): void {
  ovg.occupiedPoints = new PointMap();
  for (const node of ovg.nodes) ovg.occupiedPoints.set(node.point, node);
}
