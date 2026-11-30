// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/routing/ovg_edge.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/routing/ovg_edge.go (d2 411e9ce52).

import type { Point } from '../geo/point.ts';
import type { OVGNode } from './ovg-node.ts';

/** Go's `OVGEdge`: an edge of the visibility graph, between two of its nodes. */
export interface OVGEdge {
  from: OVGNode;
  to: OVGNode;
  /** The length of the edge, fixed when the OVG connects it: OVG nodes never move. */
  distance: number;
  /**
   * The edge's position in its OVG's `edges`, which only grows. Edges made outside
   * `connect` keep 0; a reader checks `ovg.edges[index] === edge`.
   */
  index: number;
}

/** Go's `NewOVGEdge`. */
export function newOVGEdge(from: OVGNode, to: OVGNode): OVGEdge {
  return { from, to, distance: 0, index: 0 };
}

/** Go's `(*OVGEdge).isVertical`. */
export function isVerticalEdge(e: OVGEdge): boolean {
  return e.from.point.x === e.to.point.x;
}

/** Go's `(*OVGEdge).isHorizontal`. */
export function isHorizontalEdge(e: OVGEdge): boolean {
  return e.from.point.y === e.to.point.y;
}

/** Go's `(*OVGEdge).sharePoints`: the two edges share an end point (by value). */
export function sharePoints(e: OVGEdge, other: OVGEdge): boolean {
  return (
    nonNilEquals(e.from.point, other.from.point) ||
    nonNilEquals(e.from.point, other.to.point) ||
    nonNilEquals(e.to.point, other.from.point) ||
    nonNilEquals(e.to.point, other.to.point)
  );
}

/** Go's `nonNilEquals`: two points are equal by value. */
export function nonNilEquals(p1: Point, p2: Point): boolean {
  return p1.x === p2.x && p1.y === p2.y;
}
