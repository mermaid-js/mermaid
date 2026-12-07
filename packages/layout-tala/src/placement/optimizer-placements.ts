// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/placement/sized_optimizer.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/placement/sized_optimizer.go and
// optimizer_placements.go (d2 411e9ce52): the sized optimizer's candidate generation
// (`iterPlacementsAroundPoint`, `fillPlacementPointsGuarded`, `generatePlacementPoints`,
// `placementAdder`, `generatePlacementTail`, the scratch `placementPointsScratch`) and
// `placementLimitError`.
//
// Go counts the generator's units without the guard first (`countPlacementPoints`,
// `countPlacementsAroundPoint`, `countPlacement`, the counting `placementCharge`) and charges
// them with one `Add`, replaying the stepped generator when the guard rejects the total. The
// guard keeps its state on a rejection and has no context to poll, so the stepped generator
// alone gives the same points, the same total and the same failure: that is what is ported.
// Go's dedupe set is a bitset over a window of cells plus a map for the cells outside it; a
// key's place depends only on the key, so it is one set, kept here as a map of maps.
// cspell:ignore optim Unocc unpositioned

import { copyPoint, newPoint } from '../geo/point.ts';
import type { Point } from '../geo/point.ts';
import { compareEntityIds } from '../layoutgraph/id.ts';
import { nodeEntityId } from '../layoutgraph/node.ts';
import type { Node } from '../layoutgraph/node.ts';
import { MAX_TOPOLOGY_REFERENCES } from '../layoutgraph/structure-limits.ts';
import { OptimizationResourceLimitError } from '../limits/optimization.ts';
import type { OptimizationWorkGuard } from '../limits/optimization.ts';
import { sortFunc } from '../xsort/xsort.ts';
import { MAX_OPTIMIZER_PLACEMENT_CANDIDATES } from './optimization-guard.ts';
import type { SizedOptimizer } from './sized-optimizer.ts';
import { roundToNearestCellSize } from './types.ts';

/**
 * An `ErrOptimizationResourceLimit` wrapped as Go's `fmt.Errorf("%w: <text>", …)` wraps it, for
 * the limits that are not the guard's.
 */
export function resourceLimitError(location: string, text: string): OptimizationResourceLimitError {
  const error = new OptimizationResourceLimitError(location, MAX_OPTIMIZER_PLACEMENT_CANDIDATES);
  error.message = `TALA optimization resource limit exceeded: ${text}`;
  return error;
}

/** Go's `placementLimitError`: too many placement candidates. */
export function placementLimitError(): OptimizationResourceLimitError {
  return resourceLimitError(
    'LocalOptimize',
    `TALA LocalOptimize placement candidates exceed limit ${MAX_OPTIMIZER_PLACEMENT_CANDIDATES}`
  );
}

/**
 * Go's `placementPointsScratch`: the dedupe set of cell keys, its size and the points. The set's
 * size outlives a generation: the next one first clears it, one unit per key, as Go's legacy loop
 * deleted the retained keys.
 */
export class PlacementPointsScratch {
  /** Cell keys `uint32(ix)` to the set of `uint32(iy)`. */
  seen = new Map<number, Set<number>>();
  seenCount = 0;
  points: Point[] = [];

  /** Adds the key; false when it is already in the set. */
  addKey(kx: number, ky: number): boolean {
    let column = this.seen.get(kx);
    if (column === undefined) {
      column = new Set();
      this.seen.set(kx, column);
    }
    if (column.has(ky)) return false;
    column.add(ky);
    return true;
  }

  hasKey(kx: number, ky: number): boolean {
    return this.seen.get(kx)?.has(ky) === true;
  }

  clear(): void {
    this.seen = new Map();
    this.seenCount = 0;
    this.points = [];
  }
}

/**
 * Go's `iterPlacementsAroundPoint`: `apply` at the cell point (x, y), then, when minimizing
 * itself, at every offset of the node's box around it; `apply` returning true stops.
 */
export function iterPlacementsAroundPoint(
  node: Node,
  point: { x: number; y: number },
  minimizingSelf: boolean,
  apply: (x: number, y: number) => boolean
): void {
  const cellSize = (node.graph as { cellSize: number }).cellSize;
  const { width, height } = node;
  const x = point.x * cellSize;
  const y = point.y * cellSize;
  const increment = cellSize;
  if (apply(x, y) || !minimizingSelf) return;
  for (let currentX = x - width; currentX <= x; currentX += increment) {
    for (let currentY = y - height; currentY <= y; currentY += increment) {
      if (currentX === x && currentY === y) continue;
      if (apply(currentX, currentY)) return;
    }
  }
}

/** What `fillPlacementPointsGuarded` is asked for. */
export interface PlacementRequest {
  node: Node;
  median: Point;
  /** The closest unoccupied distance. */
  minUnocc: number;
  minimizingSelf: boolean;
}

/**
 * Go's `(*sizedOptimizer).fillPlacementPointsGuarded`, with the optimizer's scratch: the candidate
 * points of a node around its median, deduplicated by cell.
 */
export function fillPlacementPointsGuarded(
  optim: SizedOptimizer,
  request: PlacementRequest,
  guard: OptimizationWorkGuard
): Point[] {
  const { node, minUnocc } = request;
  const scratch = optim.placementScratch;
  if (node.topLeft === undefined) {
    throw new Error(
      `TALA ${guard.location} placement generation requires a positioned node and median`
    );
  }
  if (minUnocc < 0 || minUnocc > 100 || !Number.isFinite(minUnocc)) {
    throw new Error(`TALA ${guard.location} placement distance must be finite and within [0, 100]`);
  }
  if (optim.cellSize <= 0 || !Number.isFinite(optim.cellSize)) {
    throw new Error(
      `TALA ${guard.location} placement generation requires a finite positive cell size`
    );
  }
  // Clear for reuse: the legacy loop deleted the retained keys one by one, a unit each.
  const retained = scratch.seenCount;
  for (let i = 0; i < retained; i++) {
    guard.step();
    scratch.seenCount--;
  }
  scratch.clear();
  const dist = minUnocc + 1;
  generatePlacementPoints(optim, { ...request, minUnocc: dist }, guard);
  // The original charge for the points.
  guard.add(scratch.points.length);
  return scratch.points;
}

/**
 * Go's `generatePlacementPoints`: the diamond around the median, then the tail. `minUnocc` is
 * the diamond's distance here.
 */
function generatePlacementPoints(
  optim: SizedOptimizer,
  request: PlacementRequest,
  guard: OptimizationWorkGuard
): void {
  const { node, minimizingSelf } = request;
  const dist = request.minUnocc;
  const add = placementAdder(optim, request.median, guard);
  for (let x = dist; x >= -dist; x--) {
    guard.step();
    const maxY = dist - Math.abs(x);
    for (let y = 0.0; y <= maxY; y++) {
      guard.step();
      // Both the negative and the positive y.
      if (y !== 0) iterPlacementsAroundPoint(node, { x, y: -y }, minimizingSelf, add);
      iterPlacementsAroundPoint(node, { x, y }, minimizingSelf, add);
    }
  }
  generatePlacementTail(optim, request, guard);
}

/**
 * Go's `placementAdder`: one unit, rounds the point, drops points past the fixed origin and
 * duplicates (by cell key) and appends the rest. Go records an error and stops; the port
 * throws, which stops at the same unit.
 */
function placementAdder(
  optim: SizedOptimizer,
  median: Point,
  guard: OptimizationWorkGuard
): (offX: number, offY: number) => boolean {
  const scratch = optim.placementScratch;
  return (offX, offY) => {
    guard.step();
    const pX = roundToNearestCellSize(median.x + offX, optim.cellSize);
    const pY = roundToNearestCellSize(median.y + offY, optim.cellSize);
    const fo = optim.fixedOrigin;
    if (fo !== undefined && (pX < fo.x || pY < fo.y)) return false;
    // uint32(int64(v)): ToUint32 truncates and keeps the low 32 bits.
    const kx = (pX / optim.cellSize) >>> 0;
    const ky = (pY / optim.cellSize) >>> 0;
    if (scratch.hasKey(kx, ky)) return false;
    if (scratch.points.length >= MAX_OPTIMIZER_PLACEMENT_CANDIDATES) throw placementLimitError();
    scratch.addKey(kx, ky);
    scratch.seenCount++;
    scratch.points.push(newPoint(pX, pY));
    return false;
  };
}

/**
 * Go's `generatePlacementTail`: after the diamond, the long-distance neighbour points, then the
 * current position of a herded node.
 */
function generatePlacementTail(
  optim: SizedOptimizer,
  request: PlacementRequest,
  guard: OptimizationWorkGuard
): void {
  const { node, median } = request;
  const scratch = optim.placementScratch;
  const add = placementAdder(optim, median, guard);
  const data = node.longDistanceNeighborRequirements;
  if (data !== undefined) addLongDistancePlacements(optim, request, data, add, guard);
  // The current position of a herded node.
  if (node.herdAssignment !== undefined) {
    if (scratch.points.length >= MAX_OPTIMIZER_PLACEMENT_CANDIDATES) throw placementLimitError();
    scratch.points.push(copyPoint(node.topLeft as Point));
  }
}

type LongDistanceRequirements = NonNullable<Node['longDistanceNeighborRequirements']>;

/** Part of Go's `generatePlacementTail`: the points beside each long-distance neighbour, by id. */
function addLongDistancePlacements(
  optim: SizedOptimizer,
  request: PlacementRequest,
  data: LongDistanceRequirements,
  add: (offX: number, offY: number) => boolean,
  guard: OptimizationWorkGuard
): void {
  const { node, median } = request;
  if (data.size > MAX_TOPOLOGY_REFERENCES) {
    throw new Error(
      `TALA ${guard.location} long-distance neighbor references exceed limit ${MAX_TOPOLOGY_REFERENCES}`
    );
  }
  const cell = Math.trunc(optim.cellSize);
  const neighbors: Node[] = [];
  for (const adjacent of data.keys()) {
    guard.step();
    neighbors.push(adjacent);
  }
  guard.addSort(neighbors.length);
  sortFunc(neighbors, (a, b) => compareEntityIds(nodeEntityId(a), nodeEntityId(b)));
  for (const adj of neighbors) {
    guard.step();
    const requirements = data.get(adj);
    const topLeft = adj.topLeft;
    if (requirements === undefined || topLeft === undefined) {
      throw new Error(`TALA ${guard.location} found an unpositioned long-distance neighbor`);
    }
    const maxW = requirements.maxWidth;
    const maxH = requirements.maxHeight;
    const ax = topLeft.x - median.x;
    const ay = topLeft.y - median.y;
    if (maxW > cell) {
      add(Math.floor((ax - node.width - maxW) / cell) * cell, ay);
      add(Math.ceil((ax + adj.width + maxW) / cell) * cell, ay);
    }
    if (maxH > cell) {
      add(ax, Math.floor((ay - node.height - maxH) / cell) * cell);
      add(ax, Math.ceil((ay + adj.height + maxH) / cell) * cell);
    }
  }
}
