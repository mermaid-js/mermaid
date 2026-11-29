// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/placement/sized_optimizer.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/placement/sized_optimizer.go (d2 411e9ce52): the
// sized optimizer's closest-unoccupied search, the stepped reference
// (`checkClosestUnoccupiedInputs`, `findClosestUnoccupiedDistanceStepped`,
// `findUnoccupiedGuarded`, `isPointOccupiedGuarded`). `SizedOptimizer` calls these from its
// methods of the same names.
// cspell:ignore optim

import { newPoint } from '../geo/point.ts';
import type { Point } from '../geo/point.ts';
import type { Node } from '../layoutgraph/node.ts';
import { nodeDebugId } from '../layoutgraph/node-placement-access.ts';
import type { OptimizationWorkGuard } from '../limits/optimization.ts';
import { MAX_OPTIMIZER_PLACEMENT_CANDIDATES } from './optimization-guard.ts';
import { resourceLimitError } from './optimizer-placements.ts';
import { indexedDoesOverlap, indexedIsOccupied } from './optimizer-spatial-index.ts';
import type { OptimizerCheckedSet } from './optimizer-unoccupied.ts';
import type { SizedOptimizer } from './sized-optimizer.ts';
import { roundToNearestCellSize } from './types.ts';

/** One node's closest-unoccupied search: what every point it tries shares. */
export interface UnoccupiedSearch {
  node: Node;
  /** The median the offsets are relative to. */
  p: Point;
  minimizingSelf: boolean;
  checked: OptimizerCheckedSet | undefined;
}

/** Go's `(*sizedOptimizer).checkClosestUnoccupiedInputs`: input errors, before any work. */
export function checkClosestUnoccupiedInputs(
  optim: SizedOptimizer,
  node: Node | undefined,
  p: Point | undefined,
  checked: OptimizerCheckedSet | undefined,
  guard: OptimizationWorkGuard
): void {
  if (node?.graph === undefined || node.topLeft === undefined || p === undefined) {
    throw new Error(
      `TALA ${guard.location} placement search requires a positioned node, graph, and point`
    );
  }
  if (optim.cellSize <= 0 || !Number.isFinite(optim.cellSize)) {
    throw new Error(`TALA ${guard.location} placement search requires a finite positive cell size`);
  }
  if (checked !== undefined && checked.len() > MAX_OPTIMIZER_PLACEMENT_CANDIDATES) {
    throw checkedLimitError(guard);
  }
}

function checkedLimitError(guard: OptimizationWorkGuard): Error {
  return resourceLimitError(
    guard.location,
    `TALA ${guard.location} checked placement count exceeds limit ${MAX_OPTIMIZER_PLACEMENT_CANDIDATES}`
  );
}

/** Whether the rounded candidate is not past the fixed origin. */
function withinFixedOrigin(optim: SizedOptimizer, x: number, y: number): boolean {
  const fo = optim.fixedOrigin;
  return fo === undefined || (x >= fo.x && y >= fo.y);
}

/**
 * Go's `(*sizedOptimizer).findClosestUnoccupiedDistanceStepped`, the reference search: the ring
 * (in cells, up to 100) of the first unoccupied placement around `p`. Points at one distance go
 * right to left, the negative y before the positive one.
 */
export function findClosestUnoccupiedDistanceStepped(
  optim: SizedOptimizer,
  search: UnoccupiedSearch,
  guard: OptimizationWorkGuard
): number {
  const { node, p } = search;
  checkClosestUnoccupiedInputs(optim, node, p, search.checked, guard);
  const cellSize = optim.cellSize;
  for (let curr = 0.0; curr <= 100.0; curr++) {
    guard.step();
    const currCell = curr * cellSize;
    let x = currCell;
    let y = 0.0;
    while (x >= -currCell) {
      guard.step();
      if (
        y !== 0 &&
        withinFixedOrigin(
          optim,
          roundToNearestCellSize(p.x + x, cellSize),
          roundToNearestCellSize(p.y - y, cellSize)
        ) &&
        findUnoccupiedGuarded(optim, search, { x, y: -y }, guard)
      ) {
        return curr;
      }
      if (
        withinFixedOrigin(
          optim,
          roundToNearestCellSize(p.x + x, cellSize),
          roundToNearestCellSize(p.y + y, cellSize)
        ) &&
        findUnoccupiedGuarded(optim, search, { x, y }, guard)
      ) {
        return curr;
      }
      if (x > 0) {
        y += cellSize;
      } else {
        y -= cellSize;
      }
      x -= cellSize;
    }
  }
  throw new Error(
    `could not find closest unoccupied distance for p=(${p.x}, ${p.y}), node=${nodeDebugId(node)}`
  );
}

/** Records the offset in the checked set; false when it was there already. */
function markChecked(
  checked: OptimizerCheckedSet | undefined,
  x: number,
  y: number,
  guard: OptimizationWorkGuard
): boolean {
  if (checked === undefined) return true;
  if (checked.has(x, y)) return false;
  if (checked.len() >= MAX_OPTIMIZER_PLACEMENT_CANDIDATES) throw checkedLimitError(guard);
  checked.add(x, y);
  return true;
}

/**
 * Go's `(*sizedOptimizer).findUnoccupiedGuarded`: whether the node fits at the offset, or (when
 * minimizing itself) at one of the offsets of its box around it.
 */
export function findUnoccupiedGuarded(
  optim: SizedOptimizer,
  search: UnoccupiedSearch,
  offset: { x: number; y: number },
  guard: OptimizationWorkGuard
): boolean {
  const { node, p, checked } = search;
  const { x, y } = offset;
  guard.step();
  if (
    markChecked(checked, x, y, guard) &&
    !isPointOccupiedGuarded(optim, { x, y }, p, node, guard)
  ) {
    return true;
  }
  if (!search.minimizingSelf) return false;
  return findUnoccupiedInBoxGuarded(optim, search, offset, guard);
}

/**
 * Part of Go's `(*sizedOptimizer).findUnoccupiedGuarded`: whether the node fits at one of the
 * offsets of its box around `offset`, other than `offset` itself.
 */
function findUnoccupiedInBoxGuarded(
  optim: SizedOptimizer,
  search: UnoccupiedSearch,
  offset: { x: number; y: number },
  guard: OptimizationWorkGuard
): boolean {
  const { node, p, checked } = search;
  const { x, y } = offset;
  for (let i = x - node.width; i <= x; i += optim.cellSize) {
    for (let j = y - node.height; j <= y; j += optim.cellSize) {
      guard.step();
      // Tried above.
      if (i === x && j === y) continue;
      if (!markChecked(checked, i, j, guard)) continue;
      if (!isPointOccupiedGuarded(optim, { x: i, y: j }, p, node, guard)) return true;
    }
  }
  return false;
}

/**
 * Go's `(*sizedOptimizer).isPointOccupiedGuarded`: whether `p` plus the offset, rounded to the
 * cell, is past the fixed origin, holds a node's top-left or makes the node overlap another.
 */
export function isPointOccupiedGuarded(
  optim: SizedOptimizer,
  offset: { x: number; y: number },
  p: Point,
  node: Node,
  guard: OptimizationWorkGuard
): boolean {
  const point = newPoint(p.x + offset.x, p.y + offset.y);
  point.x = roundToNearestCellSize(point.x, optim.cellSize);
  point.y = roundToNearestCellSize(point.y, optim.cellSize);
  const fo = optim.fixedOrigin;
  if (fo !== undefined && (point.x < fo.x || point.y < fo.y)) return true;
  const occupied = indexedIsOccupied(optim, point, guard) !== undefined;
  return occupied || indexedDoesOverlap(optim, node, point, [node], guard);
}
