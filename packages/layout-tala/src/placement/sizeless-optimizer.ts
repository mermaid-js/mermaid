// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/placement/sizeless_optimizer.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/placement/sizeless_optimizer.go (d2 411e9ce52):
// the sizeless optimizer, the first part of the routine of Freivalds and Glagolevs' "Graph
// Compact Orthogonal Layout Algorithm", and `canOptimizeNodeGuarded`. Its `occupied` map is in
// sizeless-optimizer-occupied.ts.
//
// Go's test switch `sizelessSnapshotOccupied` (copy `occupied` instead of logging its changes)
// is module state and is not ported: a pass logs its changes whenever every key it can set is
// finite, and copies the map otherwise, as Go does with the switch off.
// cspell:ignore Freivalds Glagolevs optim Sizeless sizeless SIZELESS unpositioned

import type { GoRand } from '../go-rand/index.ts';
import { round } from '../go-math/index.ts';
import { copyPoint, newPoint } from '../geo/point.ts';
import type { Point } from '../geo/point.ts';
import { PRECISION, precisionCompare } from '../geo/precision.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { owningContainer } from '../layoutgraph/node.ts';
import type { Node } from '../layoutgraph/node.ts';
import type { RunContext } from '../layoutgraph/run-context.ts';
import { InvariantError } from '../invariant/errors.ts';
import {
  MAX_OPTIMIZATION_WORK_UNITS,
  OptimizationResourceLimitError,
  OptimizationWorkGuard,
  shuffle,
} from '../limits/optimization.ts';
import { MAX_ENGINE_EDGES, MAX_ENGINE_NODES, WorkLimitError } from '../limits/work.ts';
import { newNodeEdgeLengthScorer, nodeEdgeLength } from '../placementcost/index.ts';
import type { EdgeLengthOptions } from '../placementcost/index.ts';
import {
  captureOptimizerMutationStateInto,
  chargeOptimizerScoring,
  MAX_OPTIMIZER_PLACEMENT_CANDIDATES,
  optimizerFixedOrigin,
  optimizerIsDescendantOf,
  optimizerMedianToNeighborsInto,
  OptimizerMutationSnapshot,
  optimizerSwapPositions,
} from './optimization-guard.ts';
import { OptimizerMoveScratch } from './optimizer-move-scratch.ts';
import { chargeOrReplay } from './optimizer-work.ts';
import { SizelessOccupied } from './sizeless-optimizer-occupied.ts';
import type { SizelessOccupiedChange } from './sizeless-optimizer-occupied.ts';
import { numPointsWithinManhattanDistance, restoreNodePositions } from './types.ts';

/** The scoring options of every sizeless score: origins only, direction penalized. */
const SIZELESS_SCORING: EdgeLengthOptions = {
  edgeAbductions: undefined,
  includeNodeSizes: false,
  enforceMinimumGap: false,
  penalizeDirection: true,
};

function finite(value: number): boolean {
  return Number.isFinite(value);
}

/** Go's fixed-origin cell check of the sizeless searches. */
function checkCellSize(cellSize: number, guard: OptimizationWorkGuard): void {
  if (cellSize <= 0 || Number.isNaN(cellSize) || !Number.isFinite(cellSize)) {
    throw new Error(
      `TALA ${guard.location} fixed-origin placement requires a finite positive cell size`
    );
  }
}

/**
 * The fixed origin of the node's container in lattice units, or `undefined`: the searches skip
 * points left of or above it.
 */
function latticeFixedOrigin(
  node: Node,
  graph: Graph,
  guard: OptimizationWorkGuard
): Point | undefined {
  const fixedOrigin = optimizerFixedOrigin(graph, owningContainer(node), guard);
  if (fixedOrigin !== undefined) {
    checkCellSize(graph.cellSize, guard);
    fixedOrigin.x = round(fixedOrigin.x / graph.cellSize);
    fixedOrigin.y = round(fixedOrigin.y / graph.cellSize);
  }
  return fixedOrigin;
}

function pastOrigin(fixedOrigin: Point | undefined, x: number, y: number): boolean {
  return fixedOrigin !== undefined && (x < fixedOrigin.x || y < fixedOrigin.y);
}

/**
 * Go's `sizelessOptimizer`: the state of the sizeless part of the optimization, where every node
 * is a lattice point.
 */
export class SizelessOptimizer {
  readonly mutationScratch = new OptimizerMutationSnapshot();
  readonly nodes: Node[] = [];
  readonly g: Graph;
  readonly randGenerator: GoRand | undefined;
  occupied = new SizelessOccupied();
  /** The changes of `occupied` during one pass while `logOccupied` is set, to undo them. */
  occupiedLog: SizelessOccupiedChange[] = [];
  logOccupied = false;
  /** The median's neighbour storage. */
  readonly neighbors: Node[] = [];
  /** The snapshots and descendant walks of nodes that move with descendants. */
  readonly moveScratch = new OptimizerMoveScratch();

  constructor(g: Graph, randGenerator: GoRand | undefined) {
    this.g = g;
    this.randGenerator = randGenerator;
  }

  /** Go's `logOccupiedChange`. */
  logOccupiedChange(x: number, y: number): void {
    if (this.logOccupied) {
      this.occupiedLog.push({
        x,
        y,
        previous: this.occupied.get(x, y),
        existed: this.occupied.has(x, y),
      });
    }
  }

  /** Go's `deleteOccupied`. */
  deleteOccupied(key: Point): void {
    this.logOccupiedChange(key.x, key.y);
    this.occupied.delete(key.x, key.y);
  }

  /** Go's `setOccupied`. */
  setOccupied(key: Point, node: Node): void {
    this.logOccupiedChange(key.x, key.y);
    this.occupied.set(key.x, key.y, node);
  }

  /** Go's `undoOccupiedLog`: puts `occupied` back to what it held when logging started. */
  undoOccupiedLog(): void {
    for (let i = this.occupiedLog.length - 1; i >= 0; i--) {
      const change = this.occupiedLog[i] as SizelessOccupiedChange;
      if (change.existed && change.previous !== undefined) {
        this.occupied.set(change.x, change.y, change.previous);
      } else {
        this.occupied.delete(change.x, change.y);
      }
    }
  }

  /**
   * Go's `occupiedKeysFinite`: whether every placed graph node, and every node to optimize, has a
   * finite position. Then every key a pass sets is finite, so deleting it undoes its insertion.
   */
  occupiedKeysFinite(): boolean {
    for (const node of this.g.nodes) {
      const { topLeft } = node;
      if (topLeft !== undefined && !(finite(topLeft.x) && finite(topLeft.y))) return false;
    }
    for (const node of this.nodes) {
      const { topLeft } = node;
      if (topLeft === undefined || !(finite(topLeft.x) && finite(topLeft.y))) return false;
    }
    return true;
  }

  /**
   * Go's `idle`: whether there is no node to optimize, so that a pass changes nothing and makes
   * no random draws.
   */
  idle(): boolean {
    return this.nodes.length === 0 && this.randGenerator !== undefined;
  }

  /** Go's `resetOccupied`: rebuilds `occupied`, for nodes moved outside `optimize`. */
  resetOccupied(): void {
    this.occupied = new SizelessOccupied();
    for (const n of this.g.nodes) {
      if (n.topLeft === undefined) continue;
      this.occupied.set(n.topLeft.x, n.topLeft.y, n);
    }
  }

  /**
   * Go's `optimize`: one pass over the nodes in random order. Each moves to the best free point
   * near the median of its neighbours, or else swaps with a better adjacent node.
   */
  optimize(ctx: RunContext, temp: number): void {
    this.optimizeWithLimit(ctx, temp, MAX_OPTIMIZATION_WORK_UNITS);
  }

  /** Go's `optimizeWithLimit`: a pass that rolls back everything it changed when it fails. */
  optimizeWithLimit(ctx: RunContext, temp: number, workLimit: number): void {
    const guard = new OptimizationWorkGuard(
      'sizelessOptimizer.optimize',
      workLimit,
      ctx.renderBudget ?? this.g.renderBudget
    );
    if (this.randGenerator === undefined) {
      throw new Error('TALA sizelessOptimizer.optimize requires a random generator');
    }
    try {
      const snapshot = captureOptimizerMutationStateInto(this.g, guard, this.mutationScratch);
      const occupiedRef = this.occupied;
      // Go copied `occupied` (one unit per entry) to restore it on failure. When every key the
      // pass can set is finite, a log of its changes restores the same content; the copy's units
      // are still charged.
      const logged = this.occupiedKeysFinite();
      let occupiedSnapshot: SizelessOccupied | undefined;
      const entries = this.occupied.size;
      if (logged) {
        chargeOrReplay(guard, entries, () => {
          for (let i = 0; i < entries; i++) guard.step();
        });
        this.occupiedLog = [];
        this.logOccupied = true;
      } else {
        for (let i = 0; i < entries; i++) guard.step();
        occupiedSnapshot = new SizelessOccupied();
        occupiedSnapshot.copyFrom(this.occupied);
      }
      const restoreOccupied = (): void => {
        if (occupiedSnapshot === undefined) {
          this.undoOccupiedLog();
        } else {
          occupiedRef.clear();
          occupiedRef.copyFrom(occupiedSnapshot);
        }
        this.occupied = occupiedRef;
      };
      try {
        let complete = false;
        try {
          this.optimizeGuarded(ctx, temp, guard);
          complete = true;
        } finally {
          if (!complete) {
            snapshot.restore();
            restoreOccupied();
          }
        }
      } finally {
        if (logged) {
          this.logOccupied = false;
          this.occupiedLog = [];
        }
      }
    } finally {
      this.mutationScratch.release();
    }
  }

  /** Go's `optimizeGuarded`: the pass itself. */
  optimizeGuarded(ctx: RunContext, temp: number, guard: OptimizationWorkGuard): void {
    if (this.nodes.length > MAX_ENGINE_NODES) {
      throw new Error(
        `TALA sizelessOptimizer.optimize node count exceeds limit ${MAX_ENGINE_NODES}`
      );
    }
    const random = this.randGenerator as GoRand;
    const nodeIndices: number[] = [];
    for (let i = 0; i < this.nodes.length; i++) {
      guard.step();
      nodeIndices.push(i);
    }
    shuffle(nodeIndices, random, guard);

    for (const nodeIndex of nodeIndices) {
      guard.step();
      const node = this.nodes[nodeIndex] as Node;
      const topLeft = node.topLeft;
      if (topLeft === undefined) {
        throw new Error('TALA sizelessOptimizer.optimize found an unpositioned node');
      }
      // The node can always move back to where it was.
      this.deleteOccupied(topLeft);
      const medianPoint = this.medianPointGuarded(node, temp, guard);
      const distance = this.closestUnoccupiedDistanceFor(node, medianPoint, guard);
      const points = this.placementPointsGuarded(node, medianPoint, distance, guard);
      shuffle(points, random, guard);

      const moved = this.moveNodeToBestGuarded(ctx, node, points, guard);
      if (!moved) {
        const bestSwapCandidate = this.bestSwapCandidateGuarded(ctx, node, guard);
        if (bestSwapCandidate !== undefined) {
          optimizerSwapPositions(node, bestSwapCandidate, guard);
          this.setOccupied(bestSwapCandidate.topLeft as Point, bestSwapCandidate);
        }
      }
      this.setOccupied(node.topLeft as Point, node);
    }
  }

  /** The closest free distance, with Go's wrapping of a search failure. */
  private closestUnoccupiedDistanceFor(
    node: Node,
    medianPoint: Point,
    guard: OptimizationWorkGuard
  ): number {
    try {
      return this.findClosestUnoccupiedDistanceGuarded(node, medianPoint, guard);
    } catch (error) {
      // Go wraps the error with %w: work limits and invariants keep their type.
      if (error instanceof WorkLimitError || error instanceof InvariantError) throw error;
      const reason = error instanceof Error ? error.message : String(error);
      throw new Error(`could not find an unoccupied distance for ${String(node.id)}: ${reason}`);
    }
  }

  /**
   * Go's `medianPointGuarded`: the median of the node's neighbours, jittered by up to `temp` in
   * each axis (two random draws) and rounded, never before the container's fixed origin.
   */
  medianPointGuarded(node: Node, temp: number, guard: OptimizationWorkGuard): Point {
    const random = this.randGenerator as GoRand;
    const median = optimizerMedianToNeighborsInto(node, false, undefined, guard, this.neighbors);
    let medianX = median.x;
    let medianY = median.y;

    const cell = this.g.cellSize;
    const fixedOrigin = optimizerFixedOrigin(this.g, owningContainer(node), guard);
    if (fixedOrigin !== undefined) {
      checkCellSize(cell, guard);
      // No node may be placed past the fixed origin, so it is a floor.
      if (medianX < fixedOrigin.x / cell) {
        medianX = fixedOrigin.x / cell;
        medianX += temp;
      }
      if (medianY < fixedOrigin.y / cell) {
        medianY = fixedOrigin.y / cell;
        medianY += temp;
      }
    }

    medianX += -temp + random.float64() * (2.0 * temp);
    medianY += -temp + random.float64() * (2.0 * temp);

    if (fixedOrigin !== undefined) {
      medianX = Math.max(medianX, fixedOrigin.x / cell);
      medianY = Math.max(medianY, fixedOrigin.y / cell);
    }
    return newPoint(round(medianX), round(medianY));
  }

  /**
   * Go's `FindClosestUnoccupiedDistance`: the smallest Manhattan distance from `medianPoint` at
   * which a point is free, with a guard of its own.
   */
  findClosestUnoccupiedDistance(ctx: RunContext, node: Node, medianPoint: Point): number {
    const guard = new OptimizationWorkGuard(
      'sizelessOptimizer.optimize',
      MAX_OPTIMIZATION_WORK_UNITS,
      ctx.renderBudget ?? this.g.renderBudget
    );
    return this.findClosestUnoccupiedDistanceGuarded(node, medianPoint, guard);
  }

  /**
   * Go's `findClosestUnoccupiedDistanceGuarded`: walks the rings around `medianPoint` up to 100,
   * each from right to left, below before above, and returns the first ring with a free point.
   */
  findClosestUnoccupiedDistanceGuarded(
    node: Node | undefined,
    medianPoint: Point | undefined,
    guard: OptimizationWorkGuard
  ): number {
    const graph = node?.graph;
    if (node === undefined || graph === undefined || medianPoint === undefined) {
      throw new Error(`TALA ${guard.location} placement search requires a node, graph, and median`);
    }
    const fixedOrigin = latticeFixedOrigin(node, graph, guard);
    const free = (x: number, y: number): boolean =>
      !pastOrigin(fixedOrigin, x, y) && !this.occupied.has(x, y);

    for (let curr = 0; curr <= 100; curr++) {
      guard.step();
      if (ringHasFreePoint(curr, medianPoint, free, guard)) return curr;
    }
    throw new Error(`no unoccupied points within d=100 of p=(${medianPoint.x}, ${medianPoint.y})`);
  }

  /** Go's `isOccupied`. */
  isOccupied(p: Point): boolean {
    return this.occupied.has(p.x, p.y);
  }

  /**
   * Go's `placementPointsGuarded`: the free points (not past a fixed origin) within
   * `minUnoccupiedDistance + 1` of `medianPoint`, by column from right to left.
   */
  placementPointsGuarded(
    node: Node | undefined,
    medianPoint: Point | undefined,
    minUnoccupiedDistance: number,
    guard: OptimizationWorkGuard
  ): Point[] {
    const graph = node?.graph;
    if (node === undefined || graph === undefined || medianPoint === undefined) {
      throw new Error(
        `TALA ${guard.location} placement generation requires a node, graph, and median`
      );
    }
    if (
      minUnoccupiedDistance < 0 ||
      minUnoccupiedDistance > 100 ||
      Number.isNaN(minUnoccupiedDistance) ||
      !Number.isFinite(minUnoccupiedDistance)
    ) {
      throw new Error(
        `TALA ${guard.location} placement distance must be finite and within [0, 100]`
      );
    }
    const distance = minUnoccupiedDistance + 1;
    const capacity = numPointsWithinManhattanDistance(distance) + 1;
    if (capacity < 0 || capacity > MAX_OPTIMIZER_PLACEMENT_CANDIDATES) {
      throw new OptimizationResourceLimitError(
        'sizelessOptimizer.optimize placement candidates',
        MAX_OPTIMIZER_PLACEMENT_CANDIDATES
      );
    }
    const points: Point[] = [];
    const fixedOrigin = latticeFixedOrigin(node, graph, guard);
    const addIfFree = (x: number, y: number): void => {
      if (!pastOrigin(fixedOrigin, x, y) && !this.occupied.has(x, y)) points.push({ x, y });
    };
    for (let x = distance; x >= -distance; x--) {
      guard.step();
      for (let y = 0.0; y <= distance - Math.abs(x); y++) {
        guard.step();
        if (y !== 0) addIfFree(medianPoint.x + x, medianPoint.y - y);
        addIfFree(medianPoint.x + x, medianPoint.y + y);
      }
    }
    return points;
  }

  /**
   * Go's `moveNodeToBestGuarded`: moves the node to the point of least edge length (its own
   * position on a tie) and reports whether it moved.
   */
  moveNodeToBestGuarded(
    _ctx: RunContext,
    node: Node,
    points: readonly Point[],
    guard: OptimizationWorkGuard
  ): boolean {
    const scorer = newNodeEdgeLengthScorer(node, SIZELESS_SCORING);
    try {
      const start = node.topLeft as Point;
      let leastDistance = Infinity;
      let leastDistancePoint = copyPoint(start);
      const currentNodeX = start.x;
      const currentNodeY = start.y;
      const movement = this.moveScratch.candidateMovement(node, guard);
      const originalPositions = movement.positions;
      let complete = false;
      try {
        for (const point of points) {
          guard.step();
          movement.moveAbs(point.x, point.y, guard);
          chargeOptimizerScoring(node, undefined, false, guard);
          const edgeLength = scorer.score();
          const order = precisionCompare(edgeLength, leastDistance, PRECISION);
          if (
            order === -1 ||
            (order === 0 && point.x === currentNodeX && point.y === currentNodeY)
          ) {
            leastDistance = edgeLength;
            leastDistancePoint = point;
          }
        }
        if (leastDistance === Infinity) {
          throw new Error('sizelessOptimizer.moveNodeToBest: could not find any placement');
        }
        movement.moveAbs(leastDistancePoint.x, leastDistancePoint.y, guard);
        complete = true;
      } finally {
        if (!complete) restoreNodePositions(originalPositions);
      }
      const end = node.topLeft as Point;
      return end.x !== currentNodeX || end.y !== currentNodeY;
    } finally {
      scorer.close();
    }
  }

  /**
   * Go's `bestSwapCandidateGuarded`: the adjacent node, in random order, whose swap shortens this
   * node's edges most without lengthening the other's.
   */
  bestSwapCandidateGuarded(
    _ctx: RunContext,
    node: Node,
    guard: OptimizationWorkGuard
  ): Node | undefined {
    chargeOptimizerScoring(node, undefined, false, guard);
    let minSwapL1 = nodeEdgeLength(node, SIZELESS_SCORING);
    let bestSwapCandidate: Node | undefined;

    const swapCandidates = this.swapCandidatesGuarded(node, guard);
    shuffle(swapCandidates, this.randGenerator as GoRand, guard);

    for (const swapCandidate of swapCandidates) {
      guard.step();
      chargeOptimizerScoring(swapCandidate, undefined, false, guard);
      const currentL2 = nodeEdgeLength(swapCandidate, SIZELESS_SCORING);

      let swappedL1 = 0;
      let swappedL2 = 0;
      this.moveScratch.withPositionsSwapped(node, swapCandidate, guard, () => {
        chargeOptimizerScoring(node, undefined, false, guard);
        swappedL1 = nodeEdgeLength(node, SIZELESS_SCORING);
        // The other side only matters for a swap that is better for this node.
        if (precisionCompare(swappedL1, minSwapL1, PRECISION) < 0) {
          chargeOptimizerScoring(swapCandidate, undefined, false, guard);
          swappedL2 = nodeEdgeLength(swapCandidate, SIZELESS_SCORING);
        }
      });

      // Both positions have to be better than before.
      if (
        precisionCompare(swappedL1, minSwapL1, PRECISION) < 0 &&
        precisionCompare(swappedL2, currentL2, PRECISION) <= 0
      ) {
        minSwapL1 = swappedL1;
        bestSwapCandidate = swapCandidate;
      }
    }
    return bestSwapCandidate;
  }

  /**
   * Go's `swapCandidatesGuarded`: the optimizable nodes at the four lattice points next to the
   * node: above, below, left, right. Go keeps going after a failed step and returns the last
   * error; every later step fails too, so the port throws the first.
   */
  swapCandidatesGuarded(node: Node, guard: OptimizationWorkGuard): Node[] {
    const adjacent: Node[] = [];
    const tl = node.topLeft as Point;
    const adjacentNode = (xDiff: number, yDiff: number): void => {
      guard.step();
      const other = this.occupied.get(tl.x + xDiff, tl.y + yDiff);
      if (other !== undefined && canOptimizeNodeGuarded(other, this.g, guard)) adjacent.push(other);
    };
    adjacentNode(0, -1);
    adjacentNode(0, 1);
    adjacentNode(-1, 0);
    adjacentNode(1, 0);
    return adjacent;
  }
}

/**
 * Go's `newSizelessOptimizer`: the optimizer of `g`'s nodes that have edges (or usable nears), no
 * fixed position and no tree.
 */
export function newSizelessOptimizer(
  ctx: RunContext,
  g: Graph | undefined,
  randGenerator: GoRand | undefined
): SizelessOptimizer {
  if (g === undefined) throw new Error('TALA sizelessOptimizer requires a graph');
  if (g.nodes.length > MAX_ENGINE_NODES) {
    throw new Error(`TALA sizelessOptimizer node count exceeds limit ${MAX_ENGINE_NODES}`);
  }
  if (g.edges.length > MAX_ENGINE_EDGES) {
    throw new Error(`TALA sizelessOptimizer edge count exceeds limit ${MAX_ENGINE_EDGES}`);
  }
  const guard = new OptimizationWorkGuard(
    'sizelessOptimizer.setup',
    MAX_OPTIMIZATION_WORK_UNITS,
    ctx.renderBudget ?? g.renderBudget
  );
  for (const node of g.nodes) {
    guard.step();
    const nodeGraph = node.graph;
    if (nodeGraph === undefined) {
      throw new Error('TALA sizelessOptimizer found a node without a graph');
    }
    if (node.edges.length > MAX_ENGINE_EDGES || node.nears.size > MAX_ENGINE_NODES) {
      throw new Error(
        `TALA sizelessOptimizer node ${String(node.id)} adjacency references exceed engine limits`
      );
    }
    if (nodeGraph.cellSize !== g.cellSize) {
      throw new Error(
        `mismatch of cell size, graph=${g.cellSize.toFixed(6)}, node=${nodeGraph.cellSize.toFixed(6)}`
      );
    }
  }
  const optim = new SizelessOptimizer(g, randGenerator);
  optim.resetOccupied();
  for (const node of g.nodes) {
    guard.step();
    if (canOptimizeNodeGuarded(node, g, guard)) optim.nodes.push(node);
  }
  return optim;
}

/**
 * Go's `canOptimizeNodeGuarded`: whether a node can be optimized: it has edges or a near inside
 * its container, no fixed position, and is not in a tree. Go walks `node.Nears`, a map, in random
 * order up to the first usable near, so its work there depends on the map order; the port walks
 * the set in insertion order.
 */
export function canOptimizeNodeGuarded(
  node: Node | undefined,
  g: Graph | undefined,
  guard: OptimizationWorkGuard
): boolean {
  if (node === undefined || g === undefined) {
    throw new Error(`TALA ${guard.location} found a nil optimizer node`);
  }
  if (node.edges.length === 0) {
    let hasUsableNear = false;
    for (const near of node.nears) {
      guard.step();
      if (optimizerIsDescendantOf(near, node.container, guard)) {
        hasUsableNear = true;
        break;
      }
    }
    if (!hasUsableNear) return false;
  }
  if (node.fixedTopLeft !== undefined) return false;
  return !g.nodeToTree.has(node);
}

/**
 * Part of Go's `findClosestUnoccupiedDistanceGuarded`: whether ring `curr` around `medianPoint`
 * has a free point, walked from right to left, below before above, one step per column.
 */
function ringHasFreePoint(
  curr: number,
  medianPoint: Point,
  free: (x: number, y: number) => boolean,
  guard: OptimizationWorkGuard
): boolean {
  for (let x = curr, y = 0; x >= -curr; x--) {
    guard.step();
    if (y !== 0 && free(medianPoint.x + x, medianPoint.y - y)) return true;
    if (free(medianPoint.x + x, medianPoint.y + y)) return true;
    if (x > 0) {
      y++;
    } else {
      y--;
    }
  }
  return false;
}
