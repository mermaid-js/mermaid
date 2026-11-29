// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/placementcost/geometry.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/placementcost/geometry.go (d2 411e9ce52):
// the constants and small geometry functions of placement scoring.

// cspell:ignore sizeless

import { Orientation } from '../geo/orientation.ts';
import type { Point } from '../geo/point.ts';
import { euclideanDistance } from '../geo/route.ts';
import type { Edge } from '../layoutgraph/edge.ts';
import { facingTablePorts } from '../layoutgraph/edge-table-ports.ts';
import { CONNECTED_NODE_GAP } from '../layoutgraph/geometry-policy.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { distanceBetweenBoxes as boxesDistance, distanceTo } from '../layoutgraph/node-geometry.ts';
import { labelledNodesBoundingBox } from '../layoutgraph/node-fit.ts';
import type { PlacedBox } from '../layoutgraph/node-geometry.ts';
import type { Node } from '../layoutgraph/node.ts';

export const SIZELESS_DIRECTION_DELTA_FACTOR = 0.25;
export const SYMMETRY_TOLERANCE_BAND = 1.0;

/** Go's `SideEdgeSpacing`: the minimum spacing used to distinguish aligned side ports. */
export const SIDE_EDGE_SPACING = 40.0;

/** Go's `IdealGapSize`: the target separation between connected node boundaries. */
export const IDEAL_GAP_SIZE = 2.5 * CONNECTED_NODE_GAP;

/** Go's `compassReading`: a direction as a number on a compass of eight. */
export type CompassReading = number;

/** Go's `directionCompass`. */
export function directionCompass(direction: Orientation): CompassReading {
  switch (direction) {
    case Orientation.BottomLeft:
      return -3;
    case Orientation.Left:
      return -2;
    case Orientation.TopLeft:
      return -1;
    case Orientation.Top:
      return 0;
    case Orientation.TopRight:
      return 1;
    case Orientation.Right:
      return 2;
    case Orientation.BottomRight:
      return 3;
    case Orientation.Bottom:
      return 4;
    case Orientation.NONE:
      return 0;
  }
}

/** Go's `compassDelta`: the signed distance between two readings, the short way round. */
export function compassDelta(first: CompassReading, second: CompassReading): CompassReading {
  let delta = second - first;
  if (delta > 4) delta -= 8;
  else if (delta < -4) delta += 8;
  return delta;
}

/** Go's `compassAxisDelta`: the distance between two readings on one axis (mod 4). */
export function compassAxisDelta(first: CompassReading, second: CompassReading): CompassReading {
  // `%` keeps the sign of the dividend in Go and in JavaScript alike.
  const a = (first + 4) % 4;
  const b = (second + 4) % 4;
  const delta = b - a;
  if (delta === 3) return -1;
  return delta;
}

/** Go's `distanceToPoint`. */
export function distanceToPoint(node: Node, point: Point, includeSizes: boolean): number {
  const box: PlacedBox = {
    topLeft: node.topLeft as Point,
    width: includeSizes ? node.width : 0,
    height: includeSizes ? node.height : 0,
  };
  return boxesDistance(box, { topLeft: point, width: 0, height: 0 });
}

/** Go's `placementDistance`: the distance between two nodes plus a pull toward alignment. */
export function placementDistance(first: Node, second: Node, includeSizes: boolean): number {
  const a = first.topLeft as Point;
  const b = second.topLeft as Point;
  const distance = distanceTo(first, second, includeSizes);
  let xCenter = Math.abs(a.x - b.x);
  let yCenter = Math.abs(a.y - b.y);
  if (includeSizes) {
    xCenter =
      Math.abs(a.x + first.width / 2 - (b.x + second.width / 2)) / (first.width + second.width);
    yCenter =
      Math.abs(a.y + first.height / 2 - (b.y + second.height / 2)) / (first.height + second.height);
  }
  return distance + Math.min(xCenter, yCenter) / 20;
}

/** Go's `sizelessOrientation`: where `node` lies from `other` by origins alone. */
export function sizelessOrientation(node: Node, other: Node): Orientation {
  const a = node.topLeft;
  const b = other.topLeft;
  if (a === undefined || b === undefined) return Orientation.NONE;
  if (a.y < b.y) {
    if (a.x < b.x) return Orientation.TopLeft;
    if (b.x < a.x) return Orientation.TopRight;
    return Orientation.Top;
  }
  if (b.y < a.y) {
    if (a.x < b.x) return Orientation.BottomLeft;
    if (b.x < a.x) return Orientation.BottomRight;
    return Orientation.Bottom;
  }
  if (b.x < a.x) return Orientation.Right;
  if (a.x < b.x) return Orientation.Left;
  return Orientation.NONE;
}

/** Go's `depth`: the number of containers above `node`, counting the node. */
export function depth(node: Node | undefined): number {
  let result = 0;
  for (let current = node; current !== undefined; current = current.container) result++;
  return result;
}

/** Go's `distanceBetweenTableColumns`: the cost of the distance between two table columns. */
export function distanceBetweenTableColumns(
  graph: Graph,
  edge: Edge,
  fromNode: Node | undefined,
  toNode: Node | undefined
): number {
  const ports = facingTablePorts(edge, fromNode, toNode);
  const from = fromNode ?? edge.from;
  const to = toNode ?? edge.to;
  if (ports.orientation === Orientation.NONE) {
    const { tl, br } = labelledNodesBoundingBox([from, to], true) as { tl: Point; br: Point };
    return 2 * euclideanDistance(tl.x, tl.y, br.x, br.y);
  }
  const multiplier =
    ports.orientation === Orientation.Left || ports.orientation === Orientation.Right ? 1 : 2;
  const fromPort = ports.hasFrom
    ? (ports.from as Point)
    : {
        x: (from.topLeft as Point).x + from.width / 2,
        y: (from.topLeft as Point).y + from.height / 2,
      };
  const toPort = ports.hasTo
    ? (ports.to as Point)
    : { x: (to.topLeft as Point).x + to.width / 2, y: (to.topLeft as Point).y + to.height / 2 };
  let gapCost = 0;
  if (Math.abs(fromPort.x - toPort.x) < IDEAL_GAP_SIZE) gapCost = 2 * graph.cellSize;
  return multiplier * (gapCost + euclideanDistance(fromPort.x, fromPort.y, toPort.x, toPort.y));
}
