// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/placement/axis.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/placement/axis.go (d2 411e9ce52): the layout
// axis and the traversal direction of compaction and gap reduction.

import { COLUMN } from '../layoutgraph/cluster.ts';
import type { ClusterArrangement } from '../layoutgraph/cluster.ts';

/** Go's `layoutAxis`, an `iota` enumeration with Go's numbers. */
export type LayoutAxis = 0 | 1 | 2;

export const INVALID_AXIS: LayoutAxis = 0;
export const HORIZONTAL_AXIS: LayoutAxis = 1;
export const VERTICAL_AXIS: LayoutAxis = 2;

/** Go's `(layoutAxis).valid`. */
export function axisValid(axis: LayoutAxis): boolean {
  return axis === HORIZONTAL_AXIS || axis === VERTICAL_AXIS;
}

/** Go's `(layoutAxis).isHorizontal`. */
export function axisIsHorizontal(axis: LayoutAxis): boolean {
  return axis === HORIZONTAL_AXIS;
}

/** Go's `(layoutAxis).opposite`. */
export function axisOpposite(axis: LayoutAxis): LayoutAxis {
  if (axis === HORIZONTAL_AXIS) return VERTICAL_AXIS;
  if (axis === VERTICAL_AXIS) return HORIZONTAL_AXIS;
  return INVALID_AXIS;
}

/** Go's `axisForArrangement`: a column is compacted horizontally, a row vertically. */
export function axisForArrangement(arrangement: ClusterArrangement): LayoutAxis {
  if (arrangement === COLUMN) return HORIZONTAL_AXIS;
  return VERTICAL_AXIS;
}

/** Go's `traversalDirection`, an `iota` enumeration with Go's numbers. */
export type TraversalDirection = 0 | 1 | 2;

export const INVALID_DIRECTION: TraversalDirection = 0;
export const FORWARD_DIRECTION: TraversalDirection = 1;
export const BACKWARD_DIRECTION: TraversalDirection = 2;

/** Go's `(traversalDirection).valid`. */
export function traversalDirectionValid(direction: TraversalDirection): boolean {
  return direction === FORWARD_DIRECTION || direction === BACKWARD_DIRECTION;
}

/** Go's `(traversalDirection).isForward`. */
export function traversalDirectionIsForward(direction: TraversalDirection): boolean {
  return direction === FORWARD_DIRECTION;
}

/** Go's `(traversalDirection).opposite`. */
export function traversalDirectionOpposite(direction: TraversalDirection): TraversalDirection {
  if (direction === FORWARD_DIRECTION) return BACKWARD_DIRECTION;
  if (direction === BACKWARD_DIRECTION) return FORWARD_DIRECTION;
  return INVALID_DIRECTION;
}
