// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/placement/sized_optimizer.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/placement/sized_optimizer.go (d2 411e9ce52): the
// sized optimizer's swap search (`bestSwapCandidate`), `scoreInPlace` and
// `syncHerdFencesGuarded`. `SizedOptimizer` calls these from its methods of the same names.
// cspell:ignore optim precharging

import { PRECISION, precisionCompare } from '../geo/precision.ts';
import type { Node } from '../layoutgraph/node.ts';
import { isAdjacentTo } from '../layoutgraph/node-placement-access.ts';
import type { RunContext } from '../layoutgraph/run-context.ts';
import type { OptimizationWorkGuard } from '../limits/optimization.ts';
import { shuffle } from '../limits/optimization.ts';
import { columnCrossingCost, nodeEdgeLength, nodeSymmetry } from '../placementcost/index.ts';
import type { EdgeLengthOptions } from '../placementcost/index.ts';
import { syncHerdFences } from '../proximity/herding.ts';
import {
  chargeOptimizerScoring,
  optimizerDoesOverlap,
  optimizerLeaf,
} from './optimization-guard.ts';
import { OPTIMIZER_SCORED_ALL, OPTIMIZER_SCORED_EDGE_LENGTH } from './optimizer-move.ts';
import type { OptimizerCurrentScore } from './optimizer-move.ts';
import { SCORE_MEMO_ALL, SCORE_MEMO_EDGE_LENGTH } from './optimizer-score-memo.ts';
import type { OptimizerScoreSlot } from './optimizer-score-memo.ts';
import { indexedDoesOverlap } from './optimizer-spatial-index.ts';
import type { SizedOptimizer } from './sized-optimizer.ts';

/** The scorer's options: Go's `EdgeLengthOptions` of the sized optimizer's scoring calls. */
export function sizedScoreOptions(optim: SizedOptimizer): EdgeLengthOptions {
  return {
    edgeAbductions: optim.edgeAbductions,
    includeNodeSizes: true,
    enforceMinimumGap: false,
    penalizeDirection: true,
  };
}

/** The three scores of a node at its position. */
export interface InPlaceScores {
  edgeLength: number;
  columnCrossing: number;
  symmetry: number;
}

/** A node's swap score: edge length plus column crossings minus weighted symmetry. */
function swapScore(optim: SizedOptimizer, node: Node, scores: InPlaceScores): number {
  let score = scores.edgeLength;
  score += scores.columnCrossing;
  score -= scores.symmetry * optim.symmetryCost * node.edges.length;
  return score;
}

/** The three scores computed afresh. */
function scoreFresh(optim: SizedOptimizer, node: Node): InPlaceScores {
  const edgeLength = nodeEdgeLength(node, sizedScoreOptions(optim));
  const columnCrossing = columnCrossingCost(node, optim.edgeAbductions);
  const symmetry = nodeSymmetry(node, optim.edgeAbductions);
  return { edgeLength, columnCrossing, symmetry };
}

/** `node`'s own scores for the swap search, from `current` where it holds them. */
function currentScores(
  optim: SizedOptimizer,
  node: Node,
  current: OptimizerCurrentScore | undefined
): InPlaceScores {
  let edgeLength: number;
  if (current !== undefined && current.level >= OPTIMIZER_SCORED_EDGE_LENGTH) {
    edgeLength = current.edgeLength;
  } else {
    edgeLength = nodeEdgeLength(node, sizedScoreOptions(optim));
  }
  if (current !== undefined && current.level >= OPTIMIZER_SCORED_ALL) {
    return { edgeLength, columnCrossing: current.columnCrossing, symmetry: current.symmetry };
  }
  const columnCrossing = columnCrossingCost(node, optim.edgeAbductions);
  const symmetry = nodeSymmetry(node, optim.edgeAbductions);
  return { edgeLength, columnCrossing, symmetry };
}

/**
 * Go's `(*sizedOptimizer).bestSwapCandidate`: the adjacent node whose swap with `node` lowers
 * both nodes' scores the most, or `undefined`. `current` holds `node`'s scores at its position
 * when its last `moveNodeToBest` computed them.
 */
export function bestSwapCandidate(
  optim: SizedOptimizer,
  ctx: RunContext,
  node: Node,
  current: OptimizerCurrentScore | undefined,
  guard: OptimizationWorkGuard
): Node | undefined {
  let minSwapL = Infinity;
  chargeOptimizerScoring(node, optim.edgeAbductions, true, guard);
  // node's scores at its position are pure functions of the graph, which has not changed since
  // current recorded them.
  const currentL1 = swapScore(optim, node, currentScores(optim, node, current));
  let best: Node | undefined;

  const n = optim.g.nodes.length;
  const indices: number[] = [];
  for (let i = 0; i < n; i++) {
    guard.step();
    indices.push(i);
  }
  optim.swapOrder = indices;
  shuffle(indices, optim.randGenerator, guard);

  for (const index of indices) {
    guard.step();
    const candidate = optim.g.nodes[index] as Node;
    if (!isSwapCandidate(optim, node, candidate, guard)) continue;
    chargeOptimizerScoring(candidate, optim.edgeAbductions, true, guard);
    const currentL2 = swapScore(optim, candidate, scoreInPlace(optim, ctx, candidate));
    const swapped = scoreSwapped(optim, { node, candidate, currentL1 }, guard);
    if (swapped === undefined) continue;
    const [swappedL1, swappedL2] = swapped;
    if (
      precisionCompare(swappedL1, currentL1, PRECISION) < 0 &&
      precisionCompare(swappedL1 + swappedL2, currentL1 + currentL2, PRECISION) < 0 &&
      precisionCompare(swappedL1 + swappedL2, minSwapL, PRECISION) < 0
    ) {
      minSwapL = swappedL1 + swappedL2;
      best = candidate;
    }
  }
  return best;
}

/** The swap search's filter: a free, adjacent node outside trees that fits where node is. */
function isSwapCandidate(
  optim: SizedOptimizer,
  node: Node,
  candidate: Node,
  guard: OptimizationWorkGuard
): boolean {
  if (candidate === node) return false;
  if (candidate.fixedTopLeft !== undefined) return false;
  if (!isAdjacentTo(candidate, node, true)) return false;
  if (optim.g.nodeToTree.has(candidate)) return false;
  const firstOverlap = indexedDoesOverlap(optim, candidate, node.topLeft, [node], guard);
  const secondOverlap = indexedDoesOverlap(optim, node, candidate.topLeft, [candidate], guard);
  return !(firstOverlap || secondOverlap);
}

/**
 * The scores of `node` and `candidate` with their positions swapped: `undefined` when the swap
 * overlaps; the candidate's score is 0 when node's is not lower than `currentL1` (it is not
 * needed then).
 */
function scoreSwapped(
  optim: SizedOptimizer,
  pair: { node: Node; candidate: Node; currentL1: number },
  guard: OptimizationWorkGuard
): [number, number] | undefined {
  const { node, candidate, currentL1 } = pair;
  const swapped = { valid: false, l1: 0, l2: 0 };
  optim.moveScratch.withPositionsSwapped(node, candidate, guard, () => {
    // Two nodes of different sizes may overlap after the swap: check again, without exceptions.
    const firstOverlap = optimizerDoesOverlap(candidate, candidate.topLeft, undefined, guard);
    const secondOverlap = optimizerDoesOverlap(node, node.topLeft, undefined, guard);
    if (firstOverlap || secondOverlap) return;
    swapped.valid = true;
    chargeOptimizerScoring(node, optim.edgeAbductions, true, guard);
    swapped.l1 = swapScore(optim, node, scoreFresh(optim, node));
    // No need for the candidate's score when the swap is not good for node.
    if (precisionCompare(swapped.l1, currentL1, PRECISION) < 0) {
      chargeOptimizerScoring(candidate, optim.edgeAbductions, true, guard);
      swapped.l2 = swapScore(optim, candidate, scoreFresh(optim, candidate));
    }
  });
  return swapped.valid ? [swapped.l1, swapped.l2] : undefined;
}

/**
 * Go's `(*sizedOptimizer).scoreInPlace`: `NodeEdgeLength` (with the scorer's options),
 * `ColumnCrossingCost` and `NodeSymmetry` of `node` at its position, from the score memo when it
 * holds them (leaves only), storing what it computes.
 */
export function scoreInPlace(optim: SizedOptimizer, ctx: RunContext, node: Node): InPlaceScores {
  const memo = optim.scores;
  const use = memo.usable(ctx, node);
  const topLeft = node.topLeft;
  const memoOn = use.ok && topLeft !== undefined && optimizerLeaf(node);
  let known: OptimizerScoreSlot | undefined;
  if (memoOn) {
    known = memo.lookup(node, topLeft.x, topLeft.y, use.turn, use.crossing);
    if (memo.stats !== undefined) memo.verifyHit(node, optim.edgeAbductions, known, Infinity, 0);
    if (known.level === SCORE_MEMO_ALL) {
      return {
        edgeLength: known.score,
        columnCrossing: known.columnCrossing,
        symmetry: known.symmetry,
      };
    }
  }
  const edgeLength =
    known?.level === SCORE_MEMO_EDGE_LENGTH
      ? known.score
      : nodeEdgeLength(node, sizedScoreOptions(optim));
  const columnCrossing = columnCrossingCost(node, optim.edgeAbductions);
  const symmetry = nodeSymmetry(node, optim.edgeAbductions);
  if (memoOn) {
    memo.store({
      node,
      x: topLeft.x,
      y: topLeft.y,
      version: 0,
      clock: 0,
      turn: use.turn,
      crossing: use.crossing,
      level: SCORE_MEMO_ALL,
      score: edgeLength,
      columnCrossing,
      symmetry,
    });
  }
  return { edgeLength, columnCrossing, symmetry };
}

/**
 * Go's `(*sizedOptimizer).syncHerdFencesGuarded`: syncs the herd fences, precharging the bounded
 * quadratic scan. Fences are part of what scores read: other values start a new score epoch.
 */
export function syncHerdFencesGuarded(optim: SizedOptimizer, guard: OptimizationWorkGuard): void {
  const nodes = optim.g.nodes.length;
  guard.addProduct(nodes, nodes + 1);
  guard.add(optim.g.edges.length);
  const herds: number[] = optim.scores.enabled ? herdValuesOf(optim.g.nodes) : [];
  syncHerdFences(optim.g);
  if (optim.scores.enabled && herdValuesChanged(optim.g.nodes, herds)) optim.scores.invalidate();
  optim.herdValues = herds;
}

/** Part of Go's `syncHerdFencesGuarded`: the herd values of the nodes that have a fence. */
function herdValuesOf(nodes: readonly Node[]): number[] {
  const herds: number[] = [];
  for (const node of nodes) {
    if (node.herdAssignment !== undefined) herds.push(node.herdAssignment.val);
  }
  return herds;
}

/**
 * Part of Go's `syncHerdFencesGuarded`: whether a fenced node's value differs from `herds` (or
 * there are more fenced nodes than values), bit for bit.
 */
function herdValuesChanged(nodes: readonly Node[], herds: readonly number[]): boolean {
  let i = 0;
  for (const node of nodes) {
    if (node.herdAssignment === undefined) continue;
    if (i >= herds.length || !Object.is(herds[i], node.herdAssignment.val)) return true;
    i++;
  }
  return false;
}
