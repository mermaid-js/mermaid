// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/placement/optimization_guard.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/placement/optimization_guard.go (d2 411e9ce52):
// the median of a node's neighbours, `optimizerMedian` with its comparators and sorts, and
// `optimizerMedianToNeighborsInto`.
// cspell:ignore unpositioned

import type { EdgeAbduction } from '../layoutgraph/cluster.ts';
import { compareEntityIds } from '../layoutgraph/id.ts';
import type { Node } from '../layoutgraph/node.ts';
import { MAX_TOPOLOGY_REFERENCES } from '../layoutgraph/structure-limits.ts';
import type { OptimizationWorkGuard } from '../limits/optimization.ts';
import { sortSlice } from '../go-sort/index.ts';
import { optimizerAdjacents, optimizerAdjacentsInto } from './optimization-guard-adjacents.ts';

/** Go's `optimizerMedianStackNodes`: up to this many neighbours sort by insertion. */
const OPTIMIZER_MEDIAN_STACK_NODES = 8;

/** A median: the coordinates in cells (with sizes) or in lattice units. */
export interface OptimizerMedianPoint {
  x: number;
  y: number;
}

/** A positioned node's top-left, or Go's nil dereference. */
function topLeftOf(node: Node): { x: number; y: number } {
  const { topLeft } = node;
  if (topLeft === undefined) throw new Error('TALA optimizer median read an unpositioned node');
  return topLeft;
}

function checkPositioned(node: Node, guard: OptimizationWorkGuard): void {
  if (node.topLeft === undefined) {
    throw new Error(`TALA ${guard.location} cannot compute a median with an unpositioned neighbor`);
  }
}

function finiteCellSize(node: Node, guard: OptimizationWorkGuard): number {
  const cellSize = node.graph?.cellSize ?? 0;
  if (cellSize <= 0 || Number.isNaN(cellSize) || !Number.isFinite(cellSize)) {
    throw new Error(`TALA ${guard.location} requires a finite positive cell size`);
  }
  return cellSize;
}

/**
 * Go's `optimizerMedian`: the median of the nodes' positions, by x and by y separately, of their
 * centres in cells when `includeSizes` is set.
 */
export function optimizerMedian(
  nodes: readonly Node[],
  includeSizes: boolean,
  guard: OptimizationWorkGuard
): OptimizerMedianPoint {
  if (nodes.length === 0) {
    throw new Error(`TALA ${guard.location} cannot compute a median without positioned neighbors`);
  }
  if (nodes.length > MAX_TOPOLOGY_REFERENCES) {
    throw new Error(`TALA ${guard.location} median inputs exceed limit ${MAX_TOPOLOGY_REFERENCES}`);
  }
  const first = nodes[0] as Node;
  if (nodes.length === 1) {
    guard.step();
    checkPositioned(first, guard);
    guard.addSort(1);
    guard.addSort(1);
    const topLeft = topLeftOf(first);
    if (includeSizes) {
      const cellSize = finiteCellSize(first, guard);
      return {
        x: (topLeft.x + first.width / 2) / cellSize,
        y: (topLeft.y + first.height / 2) / cellSize,
      };
    }
    return { x: topLeft.x + 0.5, y: topLeft.y + 0.5 };
  }
  const orderedByX: Node[] = [];
  const orderedByY: Node[] = [];
  for (const node of nodes) {
    guard.step();
    checkPositioned(node, guard);
    orderedByX.push(node);
    orderedByY.push(node);
  }
  if (
    nodes.length <= OPTIMIZER_MEDIAN_STACK_NODES &&
    optimizerMedianOrderUnique(orderedByX, includeSizes)
  ) {
    guard.addSort(nodes.length);
    optimizerInsertionSort(orderedByX, (a, b) => optimizerMedianLessX(a, b, includeSizes));
    guard.addSort(nodes.length);
    optimizerInsertionSort(orderedByY, (a, b) => optimizerMedianLessY(a, b, includeSizes));
    return optimizerMedianOfSorted(orderedByX, orderedByY, includeSizes, first, guard);
  }
  return optimizerMedianSorted(orderedByX, orderedByY, includeSizes, first, guard);
}

/** Go's `optimizerMedianLessX`: by x (of the centre with sizes), then by id. */
export function optimizerMedianLessX(a: Node, b: Node, includeSizes: boolean): boolean {
  let aX = topLeftOf(a).x;
  let bX = topLeftOf(b).x;
  if (includeSizes) {
    aX += a.width / 2;
    bX += b.width / 2;
  }
  if (aX === bX) return compareEntityIds(a.id, b.id) < 0;
  return aX < bX;
}

/** Go's `optimizerMedianLessY`: by y (of the centre with sizes), then by id. */
export function optimizerMedianLessY(a: Node, b: Node, includeSizes: boolean): boolean {
  let aY = topLeftOf(a).y;
  let bY = topLeftOf(b).y;
  if (includeSizes) {
    aY += a.height / 2;
    bY += b.height / 2;
  }
  if (aY === bY) return compareEntityIds(a.id, b.id) < 0;
  return aY < bY;
}

/**
 * Go's `optimizerMedianOrderUnique`: whether both median comparators order the nodes totally (no
 * key is NaN, and two different nodes never have an equal key and an equal id).
 */
export function optimizerMedianOrderUnique(nodes: readonly Node[], includeSizes: boolean): boolean {
  for (const [i, a] of nodes.entries()) {
    const aKey = medianKey(a, includeSizes);
    if (Number.isNaN(aKey.x) || Number.isNaN(aKey.y)) return false;
    if (sharesKeyWithEqualId(a, aKey, nodes.slice(0, i), includeSizes)) return false;
  }
  return true;
}

/** Part of Go's `optimizerMedianOrderUnique`: a node's median keys (its centre with sizes). */
function medianKey(node: Node, includeSizes: boolean): { x: number; y: number } {
  let x = topLeftOf(node).x;
  let y = topLeftOf(node).y;
  if (includeSizes) {
    x += node.width / 2;
    y += node.height / 2;
  }
  return { x, y };
}

/**
 * Part of Go's `optimizerMedianOrderUnique`: whether another of `earlier` has `a`'s id and an
 * equal x or y key.
 */
function sharesKeyWithEqualId(
  a: Node,
  aKey: { x: number; y: number },
  earlier: readonly Node[],
  includeSizes: boolean
): boolean {
  for (const b of earlier) {
    if (a === b || a.id !== b.id) continue;
    const bKey = medianKey(b, includeSizes);
    if (aKey.x === bKey.x || aKey.y === bKey.y) return true;
  }
  return false;
}

/** Go's `optimizerInsertionSort`. */
export function optimizerInsertionSort(nodes: Node[], less: (a: Node, b: Node) => boolean): void {
  for (let i = 1; i < nodes.length; i++) {
    for (let j = i; j > 0 && less(nodes[j] as Node, nodes[j - 1] as Node); j--) {
      const t = nodes[j] as Node;
      nodes[j] = nodes[j - 1] as Node;
      nodes[j - 1] = t;
    }
  }
}

/** Go's `optimizerMedianSorted`: the reference, sorting with Go's `sort.Slice`. */
export function optimizerMedianSorted(
  orderedByX: Node[],
  orderedByY: Node[],
  includeSizes: boolean,
  first: Node,
  guard: OptimizationWorkGuard
): OptimizerMedianPoint {
  guard.addSort(orderedByX.length);
  sortSlice(orderedByX, (a, b) => optimizerMedianLessX(a, b, includeSizes));
  guard.addSort(orderedByY.length);
  sortSlice(orderedByY, (a, b) => optimizerMedianLessY(a, b, includeSizes));
  return optimizerMedianOfSorted(orderedByX, orderedByY, includeSizes, first, guard);
}

/**
 * Go's `optimizerMedianOfSorted`: the median of the sorted positions; `first` is the first
 * neighbour, whose graph's cell size scales the median.
 */
export function optimizerMedianOfSorted(
  orderedByX: readonly Node[],
  orderedByY: readonly Node[],
  includeSizes: boolean,
  first: Node,
  guard: OptimizationWorkGuard
): OptimizerMedianPoint {
  const middle = Math.trunc(orderedByX.length / 2);
  const even = orderedByX.length % 2 === 0;
  const midX = orderedByX[middle] as Node;
  const midY = orderedByY[middle] as Node;
  let medianX: number;
  let medianY: number;
  if (includeSizes) {
    medianX = topLeftOf(midX).x + midX.width / 2;
    medianY = topLeftOf(midY).y + midY.height / 2;
    if (even) {
      const prevX = orderedByX[middle - 1] as Node;
      const prevY = orderedByY[middle - 1] as Node;
      medianX = (medianX + topLeftOf(prevX).x + prevX.width / 2) / 2;
      medianY = (medianY + topLeftOf(prevY).y + prevY.height / 2) / 2;
    }
    const cellSize = finiteCellSize(first, guard);
    medianX /= cellSize;
    medianY /= cellSize;
  } else {
    medianX = topLeftOf(midX).x + 0.5;
    medianY = topLeftOf(midY).y + 0.5;
    if (even) {
      medianX = (medianX + topLeftOf(orderedByX[middle - 1] as Node).x) / 2;
      medianY = (medianY + topLeftOf(orderedByY[middle - 1] as Node).y) / 2;
    }
  }
  return { x: medianX, y: medianY };
}

/**
 * Go's `optimizerMedianToNeighborsInto`: the median of `optimizerAdjacents(node, …)`. With a
 * `buffer`, the neighbours are collected in it, and it is emptied again afterwards.
 */
export function optimizerMedianToNeighborsInto(
  node: Node,
  includeSizes: boolean,
  edgeAbductions: readonly EdgeAbduction[] | undefined,
  guard: OptimizationWorkGuard,
  buffer?: Node[]
): OptimizerMedianPoint {
  if (buffer === undefined) {
    return optimizerMedian(optimizerAdjacents(node, edgeAbductions, guard), includeSizes, guard);
  }
  const adjacents = optimizerAdjacentsInto(node, edgeAbductions, guard, buffer);
  try {
    return optimizerMedian(adjacents, includeSizes, guard);
  } finally {
    adjacents.length = 0;
  }
}
