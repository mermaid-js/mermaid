// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/packing/test_helpers_test.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/packing/test_helpers_test.go (d2 411e9ce52):
// `captureExactRouteTest`, `changed`, `assertRestored` and `routeWithSpareCapacity`, with the
// graph builders the packing specs share.
//
// Go's helpers also check a slice's capacity and backing array. An array has neither, so a
// route snapshot keeps the array, its elements and their values: the array and every point
// object must be the same, with the same coordinates.

import { newPoint } from '../../geo/point.ts';
import type { Point } from '../../geo/point.ts';
import type { Edge } from '../../layoutgraph/edge.ts';
import { addNewNodeToContainer, connect, newGraph } from '../../layoutgraph/graph.ts';
import type { Graph } from '../../layoutgraph/graph.ts';
import { newNode, setShape } from '../../layoutgraph/node.ts';
import type { Node } from '../../layoutgraph/node.ts';
import { newRunContext } from '../../layoutgraph/run-context.ts';
import type { RunContext } from '../../layoutgraph/run-context.ts';

/** A context for one `pack` (Go's `context.Background()`). */
export function packContext(): RunContext {
  return newRunContext('BinPack');
}

/** A placed node of the given size. */
export function placedNode(id: number, width: number, height: number, x: number, y: number): Node {
  const node = newNode(id, width, height);
  node.topLeft = newPoint(x, y);
  return node;
}

/** Adds `node` to `graph` in `container` (Go's `AddNewNodeToContainer`) and returns it. */
export function addTo(graph: Graph, container: Node | undefined, node: Node): Node {
  addNewNodeToContainer(graph, container, node);
  return node;
}

/** Connects two nodes with a route. */
export function routed(graph: Graph, from: Node, to: Node, points: readonly Point[]): Edge {
  const edge = connect(graph, from, to);
  edge.points = [...points];
  return edge;
}

/** Points from coordinate pairs. */
export function pts(...coordinates: (readonly [number, number])[]): Point[] {
  return coordinates.map(([x, y]) => newPoint(x, y));
}

/** Go's `routeWithSpareCapacity`: the route; an array has no capacity to spare. */
export function routeWithSpareCapacity(...points: Point[]): Point[] {
  return points;
}

/** Go's `exactRouteTestSnapshot`. */
export interface RouteSnapshot {
  edge: Edge;
  points: Point[];
  elements: Point[];
  values: Point[];
}

/** Go's `captureExactRouteTest`. */
export function captureRoute(edge: Edge): RouteSnapshot {
  return {
    edge,
    points: edge.points,
    elements: [...edge.points],
    values: edge.points.map((p) => ({ x: p.x, y: p.y })),
  };
}

/** Go's `(exactRouteTestSnapshot).changed`. */
export function routeChanged(s: RouteSnapshot): boolean {
  const points = s.edge.points;
  if (points !== s.points || points.length !== s.elements.length) return true;
  return points.some((p, i) => {
    const value = s.values[i] as Point;
    return p !== s.elements[i] || p.x !== value.x || p.y !== value.y;
  });
}

/** Go's `(exactRouteTestSnapshot).assertRestored`: the same array, points and values. */
export function routeRestored(s: RouteSnapshot): boolean {
  return !routeChanged(s);
}

/** A node's position, the object and its value, to check an exact restore. */
export interface PositionSnapshot {
  node: Node;
  pointer: Point | undefined;
  value: Point | undefined;
}

export function capturePosition(node: Node): PositionSnapshot {
  const pointer = node.topLeft;
  return { node, pointer, value: pointer === undefined ? undefined : { ...pointer } };
}

/** The node has its point object back, with the same value. */
export function positionRestored(s: PositionSnapshot): boolean {
  const topLeft = s.node.topLeft;
  if (topLeft !== s.pointer) return false;
  return topLeft === undefined || (topLeft.x === s.value?.x && topLeft.y === s.value.y);
}

/**
 * The container of Go's correctness tests: 700 by 600 at (20, 30), a square unless `shapeType`
 * says otherwise, with a desired width of 700 unless `desired` is false.
 */
export function squareContainer(graph: Graph, shapeType = 'Square', desired = true): Node {
  const container = placedNode(1, 700, 600, 20, 30);
  setShape(container, shapeType);
  if (desired) container.desiredWidth = 700;
  return addTo(graph, undefined, container);
}

export { newGraph };
