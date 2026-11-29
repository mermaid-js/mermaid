// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/placementcost/obstruction_bounds.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/placementcost/obstruction_bounds.go
// (d2 411e9ce52).

import type { Node } from '../layoutgraph/node.ts';

/**
 * Go's `obstructionBounds`: a box that encloses the straight, L-shaped and alternate midpoint
 * routes that placement scoring considers. An obstacle outside it cannot block any of those
 * routes. It is only a rejection filter: intersecting boxes still go through the original
 * ancestry and segment predicates in their original order.
 */
export interface ObstructionBounds {
  left: number;
  top: number;
  right: number;
  bottom: number;
  usable: boolean;
}

/** Go's `obstructionBounds{}`: not usable. */
const UNUSABLE: ObstructionBounds = { left: 0, top: 0, right: 0, bottom: 0, usable: false };

/** Go's `scoringNodeBounds`. */
export function scoringNodeBounds(node: Node | undefined): ObstructionBounds {
  if (node?.topLeft === undefined) return UNUSABLE;
  const x = node.topLeft.x;
  const y = node.topLeft.y;
  const right = x + node.width;
  const bottom = y + node.height;
  // Keep non-finite and overflow-prone trial geometry on the original path.
  const bound = Number.MAX_VALUE / 8;
  const usable =
    x >= -bound &&
    x <= bound &&
    y >= -bound &&
    y <= bound &&
    right >= -bound &&
    right <= bound &&
    bottom >= -bound &&
    bottom <= bound;
  return {
    left: Math.min(x, right),
    top: Math.min(y, bottom),
    right: Math.max(x, right),
    bottom: Math.max(y, bottom),
    usable,
  };
}

/** Go's `(obstructionBounds).including`. */
export function includingBounds(
  bounds: ObstructionBounds,
  other: ObstructionBounds
): ObstructionBounds {
  return {
    left: Math.min(bounds.left, other.left),
    top: Math.min(bounds.top, other.top),
    right: Math.max(bounds.right, other.right),
    bottom: Math.max(bounds.bottom, other.bottom),
    usable: bounds.usable && other.usable,
  };
}

/**
 * Go's `(obstructionBounds).excludes`: the node lies wholly outside the bounds on one side.
 * Paired comparisons also handle negative dimensions and never reject a dimension containing
 * NaN. Infinite obstacle bounds use the original path.
 */
export function excludesNode(bounds: ObstructionBounds, node: Node | undefined): boolean {
  if (!bounds.usable || node?.topLeft === undefined) return false;
  return excludesGeometry(bounds, true, node.topLeft.x, node.topLeft.y, node.width, node.height);
}

/**
 * Go's `(obstructionBounds).excludesGeometry`: `excludes` for a node whose top left was
 * (`x`, `y`) (present when `hasTopLeft`) and whose size was `width` by `height`.
 */
export function excludesGeometry(
  bounds: ObstructionBounds,
  hasTopLeft: boolean,
  x: number,
  y: number,
  width: number,
  height: number
): boolean {
  if (!bounds.usable || !hasTopLeft) return false;
  const right = x + width;
  const bottom = y + height;
  // v - v is 0 exactly when v is finite (Inf - Inf and NaN - NaN are NaN), so the sum below
  // is 0 exactly when all four values are finite.
  if (x - x + (y - y) + (right - right) + (bottom - bottom) !== 0) return false;
  return (
    (x < bounds.left && right < bounds.left) ||
    (x > bounds.right && right > bounds.right) ||
    (y < bounds.top && bottom < bounds.top) ||
    (y > bounds.bottom && bottom > bounds.bottom)
  );
}
