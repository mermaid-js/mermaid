// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/routing/trace.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/routing/trace.go (d2 411e9ce52):
// `traceToShapeBorder` and `routeTouchingPins` (#1477). The stage of the same Go file
// (`TraceEdgesToShapeBorder`) is in trace-stage.ts, and `traceToShapeBorderGuarded` of
// standalone_route_guard.go, which it runs on each edge, in standalone-route-guard-trace.ts.

import { intersectionPoint } from '../geo/intersections.ts';
import { Orientation } from '../geo/orientation.ts';
import { copyPoint, newPoint } from '../geo/point.ts';
import type { Point } from '../geo/point.ts';
import { addVector } from '../geo/point-vector.ts';
import { round } from '../go-math/index.ts';
import { isBorder, isOutside } from '../label/geometry.ts';
import type { Edge } from '../layoutgraph/edge.ts';
import { MIN_PORT_CLEARANCE } from '../layoutgraph/geometry-policy.ts';
import type { Node } from '../layoutgraph/node.ts';
import { center } from '../layoutgraph/node-geometry.ts';
import { portOrientation } from '../layoutgraph/node-port-orientation.ts';
import { modifierElementAdjustments } from '../layoutgraph/nodes-bounds.ts';
import { SHAPE_TYPES } from '../nodeshape/shape-types.ts';
import { traceToShapeBorder as traceToD2ShapeBorder } from '../shape/trace.ts';

/** A node's position before `moveModifierEnd` moved it: the object and its old value. */
interface MovedPosition {
  readonly pointer: Point;
  readonly value: Point;
}

/**
 * One end of Go's `traceToShapeBorder` for a 3D or multiple node: the box moves by the
 * modifier's offset, and the route's end moves onto the moved box's right or top side, so that
 * the trace reaches the drawn front face. `end` is the route's point at the node and `next`
 * the one after it. Returns the position to restore, or `undefined` when nothing moved.
 */
function moveModifierEnd(node: Node, end: Point, next: Point): MovedPosition | undefined {
  const { dx, dy } = modifierElementAdjustments(node);
  if (dx === 0 && dy === 0) return undefined;
  const topLeft = node.topLeft as Point;
  if (!(end.x > topLeft.x + dx && end.y < topLeft.y + node.height - dy)) return undefined;
  const moved: MovedPosition = { pointer: topLeft, value: copyPoint(topLeft) };
  const orientation = portOrientation(node, end);
  let newEnd: Point | undefined;
  if (orientation === Orientation.Right || end.x === moved.value.x + node.width) {
    topLeft.x += dx;
    const topRight = addVector(topLeft, [node.width, 0]);
    const bottomRight = addVector(topRight, [0, node.height]);
    newEnd = intersectionPoint(end, next, topRight, bottomRight);
  } else if (orientation === Orientation.Top || end.y === moved.value.y) {
    topLeft.y -= dy;
    const topRight = addVector(topLeft, [node.width, 0]);
    newEnd = intersectionPoint(end, next, topLeft, topRight);
  }
  if (newEnd !== undefined) {
    end.x = newEnd.x;
    end.y = newEnd.y;
  }
  return moved;
}

function restorePosition(node: Node, moved: MovedPosition | undefined): void {
  if (moved === undefined) return;
  moved.pointer.x = moved.value.x;
  moved.pointer.y = moved.value.y;
  node.topLeft = moved.pointer;
}

/**
 * Go's `traceToShapeBorder`: each end of the route moved from the node's box to its shape's
 * border. A 3D or multiple node is traced on its box moved to the front face, then put back.
 */
export function routingTraceToShapeBorder(edge: Edge | undefined): void {
  if (edge === undefined || edge.points.length < 2) return;
  const fromNode = edge.from;
  const toNode = edge.to;
  let fromMoved: MovedPosition | undefined;
  let toMoved: MovedPosition | undefined;
  try {
    const points = edge.points;
    fromMoved = moveModifierEnd(fromNode, points[0] as Point, points[1] as Point);
    toMoved = moveModifierEnd(
      toNode,
      points[points.length - 1] as Point,
      points[points.length - 2] as Point
    );
    let borderPoint = traceToD2ShapeBorder(fromNode.shape, points[0] as Point, points[1] as Point);
    points[0] = borderPoint;
    borderPoint = traceToD2ShapeBorder(
      toNode.shape,
      points[points.length - 1] as Point,
      points[points.length - 2] as Point
    );
    points[points.length - 1] = borderPoint;
  } finally {
    // In reverse order, in case both ends are one node.
    restorePosition(toNode, toMoved);
    restorePosition(fromNode, fromMoved);
  }
}

/** The edge joins the only two nodes of its graph, both pinned and at the root. */
function isPinnedPair(edge: Edge): boolean {
  const { from, to } = edge;
  return (
    from !== to &&
    from.graph?.nodes.length === 2 &&
    from.graph.edges.length === 1 &&
    from.fixedTopLeft !== undefined &&
    to.fixedTopLeft !== undefined &&
    from.container === undefined &&
    to.container === undefined
  );
}

/** An end has no authored decoration on its border and is a square or a hexagon. */
function hasFreeBorder(n: Node): boolean {
  // An authored decoration on the border can occupy the exterior lane.
  const label = n.label;
  if (
    n.icon !== undefined ||
    (label !== undefined &&
      label.positionFixed &&
      (isOutside(label.position) || isBorder(label.position)))
  ) {
    return false;
  }
  return n.shape.type === SHAPE_TYPES.Square || n.shape.type === SHAPE_TYPES.Hexagon;
}

/** Go's guard of `routeTouchingPins`: the pair and the edge it applies to. */
function touchingPinsApply(edge: Edge): boolean {
  const { from, to } = edge;
  if (!isPinnedPair(edge) || edge.isCurve) return false;
  if (!(from.is3D || from.isMultiple || to.is3D || to.isMultiple)) return false;
  return hasFreeBorder(from) && hasFreeBorder(to);
}

/**
 * Go's `routeTouchingPins`: when a modifier reaches the other pinned shape and tracing used up
 * the whole connector, route the isolated pair through two exposed sides instead (both
 * modifiers extend up and right, so the left and bottom faces are free).
 */
export function routeTouchingPins(edge: Edge): void {
  if (!touchingPinsApply(edge)) return;
  const { from, to } = edge;
  const start = center(from);
  const end = center(to);
  // Border tracing snaps non-rectangular ports to whole units.
  start.x = round(start.x);
  start.y = round(start.y);
  end.x = round(end.x);
  end.y = round(end.y);
  const first = newPoint(start.x, start.y);
  const last = newPoint(end.x, end.y);
  const fromTopLeft = from.topLeft as Point;
  const toTopLeft = to.topLeft as Point;
  if (fromTopLeft.y + from.height <= toTopLeft.y || toTopLeft.y + to.height <= fromTopLeft.y) {
    start.x = fromTopLeft.x;
    end.x = toTopLeft.x;
    first.x = Math.min(start.x, end.x) - MIN_PORT_CLEARANCE;
    last.x = first.x;
  } else if (fromTopLeft.x + from.width <= toTopLeft.x || toTopLeft.x + to.width <= fromTopLeft.x) {
    start.y = fromTopLeft.y + from.height;
    end.y = toTopLeft.y + to.height;
    first.y = Math.max(start.y, end.y) + MIN_PORT_CLEARANCE;
    last.y = first.y;
  } else {
    return;
  }
  edge.points = [start, first, last, end];
  routingTraceToShapeBorder(edge);
}
