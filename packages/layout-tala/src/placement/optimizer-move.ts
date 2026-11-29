// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/placement/optimizer_move.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/placement/optimizer_move.go (d2 411e9ce52): the
// sized optimizer's `moveNodeToBestAfterSearch`, `moveNodeToBest` and `moveNodeToBestWith` (the
// candidate loop that moves a node to the best of its points) and `optimizerCurrentScore`, the
// scores of a leaf at its own position kept for the swap search that follows.
//
// Go answers the loop's canMove checks from the closest-unoccupied search's scan table when that
// search is prepared (the counted path) and charges their units with one `Add`, replaying them
// stepped (`replayMoveNodeSteps`) on a rejection. The port's search is never prepared (see
// `optimizer-unoccupied.ts`), so this is Go's stepped loop: every check runs `indexedCanMove`
// and every unit is charged as it is taken, which is the counted path's total and failure point.
// Only the counted path's leaves use the score memo and record their own scores, so the stepped
// loop does neither, as in Go.
// cspell:ignore discardable optim

import { copyPoint } from '../geo/point.ts';
import type { Point } from '../geo/point.ts';
import { PRECISION, precisionCompare } from '../geo/precision.ts';
import { boxesOverlap } from '../geo/box.ts';
import { GoPanic } from '../go-runtime/panic.ts';
import { CONTAINER_PADDING } from '../layoutgraph/geometry-gaps.ts';
import { graphTurnCost } from '../layoutgraph/graph-costs.ts';
import type { Node } from '../layoutgraph/node.ts';
import type { RunContext } from '../layoutgraph/run-context.ts';
import type { OptimizationWorkGuard } from '../limits/optimization.ts';
import {
  columnCrossingCost,
  newNodeEdgeLengthSweepScorer,
  nodeSymmetry,
} from '../placementcost/index.ts';
import type { NodeEdgeLengthScorer } from '../placementcost/index.ts';
import { chargeOptimizerScoring } from './optimization-guard.ts';
import { positionsExact } from './optimizer-score-memo.ts';
import { indexedCanMove } from './optimizer-spatial-index.ts';
import type { SizedOptimizer } from './sized-optimizer.ts';
import { restoreNodePositions } from './types.ts';

/** Go's `optimizerScoredNothing`, `optimizerScoredEdgeLength`, `optimizerScoredAll`. */
export const OPTIMIZER_SCORED_NOTHING = 0;
export const OPTIMIZER_SCORED_EDGE_LENGTH = 1;
export const OPTIMIZER_SCORED_ALL = 2;

/**
 * Go's `optimizerCurrentScore`: the scores of a leaf at its own position that its last
 * `moveNodeToBest` computed, for the swap search that follows when it did not move. `x`, `y`,
 * `width` and `height` stand for their bits (compared with `Object.is`).
 */
export class OptimizerCurrentScore {
  node: Node | undefined = undefined;
  x = 0;
  y = 0;
  width = 0;
  height = 0;
  edges = 0;
  level = OPTIMIZER_SCORED_NOTHING;
  /** `Score`, equal to `NodeEdgeLength` with the scorer's options. */
  edgeLength = 0;
  columnCrossing = 0;
  symmetry = 0;

  /**
   * Go's `record`: keeps scores computed with `node` at its current position unless more of
   * them are already kept (the values at one position are equal).
   */
  record(
    node: Node,
    level: number,
    scores: { edgeLength: number; columnCrossing: number; symmetry: number }
  ): void {
    if (this.node === node && this.level >= level && this.matches(node)) return;
    const topLeft = node.topLeft as Point;
    this.node = node;
    this.x = topLeft.x;
    this.y = topLeft.y;
    this.width = node.width;
    this.height = node.height;
    this.edges = node.edges.length;
    this.level = level;
    this.edgeLength = scores.edgeLength;
    this.columnCrossing = scores.columnCrossing;
    this.symmetry = scores.symmetry;
  }

  /** Go's `holdsAll`: all three scores are kept for exactly this position. */
  holdsAll(node: Node): boolean {
    return this.level === OPTIMIZER_SCORED_ALL && this.matches(node);
  }

  /** Go's `matches`: `node` is where and what it was when scored. */
  matches(node: Node | undefined): boolean {
    const topLeft = node?.topLeft;
    return (
      this.level !== OPTIMIZER_SCORED_NOTHING &&
      node !== undefined &&
      this.node === node &&
      topLeft !== undefined &&
      Object.is(topLeft.x, this.x) &&
      Object.is(topLeft.y, this.y) &&
      Object.is(node.width, this.width) &&
      Object.is(node.height, this.height) &&
      node.edges.length === this.edges
    );
  }
}

/**
 * Go's `(*sizedOptimizer).moveNodeToBestAfterSearch`: `moveNodeToBest` right after the node's
 * closest-unoccupied search, its candidate generation and shuffle.
 */
export function moveNodeToBestAfterSearch(
  optim: SizedOptimizer,
  ctx: RunContext,
  node: Node,
  points: readonly Point[],
  mustImprove: boolean,
  guard: OptimizationWorkGuard
): boolean {
  return moveNodeToBest(optim, ctx, node, points, { mustImprove, afterSearch: true }, guard);
}

/** Go's `(*sizedOptimizer).moveNodeToBest`. */
function moveNodeToBest(
  optim: SizedOptimizer,
  ctx: RunContext,
  node: Node,
  points: readonly Point[],
  mode: { mustImprove: boolean; afterSearch: boolean },
  guard: OptimizationWorkGuard
): boolean {
  const search = optim.unoccupied;
  try {
    optim.current = new OptimizerCurrentScore();
    // Set by a successful search that leaves every node it moved at its exact starting bits.
    optim.moveExact = false;
    // Go takes the counted path when the search is prepared for node; it never is here.
    const positioned = node.graph !== undefined && node.topLeft !== undefined;
    if (positioned && !(mode.afterSearch && search.preparedFor(optim, node))) {
      search.prepare(optim, node);
    }
    return moveNodeToBestWith(optim, ctx, node, points, mode.mustImprove, guard);
  } finally {
    search.release();
  }
}

/** The scores of `node` where it is now: the scorer's, the column crossings and the symmetry. */
function scoreHere(
  optim: SizedOptimizer,
  node: Node,
  edgeLength: number
): { edgeLength: number; columnCrossing: number; symmetry: number } {
  return {
    edgeLength,
    columnCrossing: columnCrossingCost(node, optim.edgeAbductions),
    symmetry: nodeSymmetry(node, optim.edgeAbductions),
  };
}

/** One `moveNodeToBestWith` run: the node, its scorer and the best candidate so far. */
interface MoveRun {
  optim: SizedOptimizer;
  node: Node;
  scorer: NodeEdgeLengthScorer;
  symmetryCost: number;
  currentNodeX: number;
  currentNodeY: number;
  leastDistance: number;
  leastDistancePoint: Point;
}

/**
 * Go's `(*sizedOptimizer).moveNodeToBestWith` with its search nil, the stepped loop: moves `node`
 * to the best of `points`. It reports whether the node moved.
 */
function moveNodeToBestWith(
  optim: SizedOptimizer,
  _ctx: RunContext,
  node: Node,
  points: readonly Point[],
  mustImprove: boolean,
  guard: OptimizationWorkGuard
): boolean {
  // Only node and its descendants move between the scorer's calls, the sweep scorer's contract.
  const scorer = newNodeEdgeLengthSweepScorer(node, {
    edgeAbductions: optim.edgeAbductions,
    includeNodeSizes: true,
    enforceMinimumGap: false,
    penalizeDirection: true,
  });
  try {
    const symmetryCost = optim.cellSize * node.edges.length;
    let leastDistance = Infinity;
    // Go charges and scores before it reads the node's position.
    if (mustImprove) {
      chargeOptimizerScoring(node, optim.edgeAbductions, true, guard);
      const scores = scoreHere(optim, node, scorer.score());
      leastDistance = scores.edgeLength;
      leastDistance += scores.columnCrossing;
      leastDistance -= scores.symmetry * symmetryCost;
    }
    const topLeft = node.topLeft;
    if (topLeft === undefined) throw new GoPanic(`TALA node ${String(node.id)} has no position`);
    const run: MoveRun = {
      optim,
      node,
      scorer,
      symmetryCost,
      currentNodeX: topLeft.x,
      currentNodeY: topLeft.y,
      leastDistance,
      leastDistancePoint: copyPoint(topLeft),
    };
    return moveAlongPoints(run, points, guard);
  } finally {
    scorer.close();
  }
}

/** The candidate loop of `moveNodeToBestWith`, then the move to the best point. */
function moveAlongPoints(
  run: MoveRun,
  points: readonly Point[],
  guard: OptimizationWorkGuard
): boolean {
  const { optim, node } = run;
  const movement = optim.moveScratch.candidateMovement(node, guard);
  const originalPositions = movement.positions;
  let complete = false;
  try {
    for (const point of points) {
      guard.step();
      const { x, y } = point;
      const fo = optim.fixedOrigin;
      if (fo !== undefined && (x < fo.x || y < fo.y)) continue;
      // The original position: the node can always move back to it.
      let canMove = x === run.currentNodeX && y === run.currentNodeY;
      if (!canMove) canMove = indexedCanMove(optim, node, point, guard);
      if (!canMove) continue;
      movement.moveAbs(x, y, guard);
      chargeOptimizerScoring(node, optim.edgeAbductions, true, guard);
      scoreCandidate(run, point, guard);
    }
    if (run.leastDistance === Infinity) {
      throw new Error('sizedOptimizer: could not find any placement');
    }
    movement.moveAbs(run.leastDistancePoint.x, run.leastDistancePoint.y, guard);
    complete = true;
  } finally {
    if (!complete) restoreNodePositions(originalPositions);
  }
  optim.moveExact = positionsExact(originalPositions);
  const after = node.topLeft as Point;
  const moved = after.x !== run.currentNodeX || after.y !== run.currentNodeY;
  if (moved) optim.current = new OptimizerCurrentScore();
  return moved;
}

/** Scores the node at `point` (where it now is) and keeps it when it is the best so far. */
function scoreCandidate(run: MoveRun, point: Point, guard: OptimizationWorkGuard): void {
  const { optim, node, symmetryCost } = run;
  const discardable = run.leastDistance !== Infinity;
  // The value only discards the candidate, or is the full score (see scoreUnlessAbove).
  let edgeLength = run.scorer.scoreUnlessAbove(symmetryCost, run.leastDistance);
  if (
    discardable &&
    precisionCompare(edgeLength - symmetryCost, run.leastDistance, PRECISION) === 1
  ) {
    // Clearly worse.
    return;
  }
  const scores = scoreHere(optim, node, edgeLength);
  edgeLength += scores.columnCrossing;
  edgeLength -= scores.symmetry * symmetryCost;

  for (const o of optim.obstacles) {
    guard.step();
    const obstacleTopLeft = o.topLeft as Point;
    if (obstacleTopLeft.x === -CONTAINER_PADDING && obstacleTopLeft.y === -CONTAINER_PADDING) {
      continue;
    }
    if (boxesOverlap(node, o)) edgeLength += 3 * graphTurnCost(optim.g);
  }

  const order = precisionCompare(edgeLength, run.leastDistance, PRECISION);
  if (order === -1) {
    run.leastDistance = edgeLength;
    run.leastDistancePoint = point;
  } else if (order === 0 && point.x === run.currentNodeX && point.y === run.currentNodeY) {
    run.leastDistance = edgeLength;
    run.leastDistancePoint = point;
  }
}
