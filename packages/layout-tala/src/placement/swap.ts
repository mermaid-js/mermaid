// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/placement/swap.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/placement/swap.go (d2 411e9ce52):
// `swapPositions`, `smartSwapPositions`, `swapNeighbourhood`, `nearestSwapCandidates` and
// `swapOptimize` (#1472). `Swap`, the `SwapStuff` stage, is in stages.ts, where Go has it.

import { Orientation } from '../geo/orientation.ts';
import { PRECISION, precisionCompare } from '../geo/precision.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { orientation } from '../layoutgraph/node-geometry.ts';
import { moveNodeAbsWithChildren, moveNodeWithChildren } from '../layoutgraph/node-overlap.ts';
import type { Node } from '../layoutgraph/node.ts';
import { hasLeakyEdge } from '../layoutgraph/refinement-access.ts';
import type { RunContext } from '../layoutgraph/run-context.ts';
import {
  addOp,
  clearTransaction,
  commitTransaction,
  newRequestTransaction,
  releaseTransaction,
  rollbackTransaction,
  updateTransactionState,
} from '../layoutgraph/transaction.ts';
import type { Transaction } from '../layoutgraph/transaction.ts';
import {
  columnCrossingCost,
  newEdgeLengthSession,
  nodeEdgeLength,
  nodeSymmetry,
} from '../placementcost/index.ts';
import type { EdgeLengthOptions, EdgeLengthSession } from '../placementcost/index.ts';
import { requireTopLeft } from '../trees/types.ts';

/** Go's `swapPositions`: the two nodes trade top-left corners, with their children. */
export function swapPositions(nodeA: Node, nodeB: Node): void {
  const a = requireTopLeft(nodeA);
  const b = requireTopLeft(nodeB);
  const tmpX = a.x;
  const tmpY = a.y;
  moveNodeWithChildren(nodeA, b.x - a.x, b.y - a.y);
  moveNodeWithChildren(nodeB, tmpX - b.x, tmpY - b.y);
}

/**
 * Go's `smartSwapPositions`: the two nodes trade places keeping the sides that face away from
 * each other where they were, so nodes of different sizes swap without a gap or an overlap.
 */
export function smartSwapPositions(nodeA: Node, nodeB: Node): void {
  const a = requireTopLeft(nodeA);
  const b = requireTopLeft(nodeB);
  const tmpX = a.x;
  const tmpY = a.y;
  // The corners each node may take, chosen by where A is from B.
  const right = b.x + nodeB.width - nodeA.width;
  const bottom = b.y + nodeB.height - nodeA.height;
  const otherRight = tmpX + nodeA.width - nodeB.width;
  const otherBottom = tmpY + nodeA.height - nodeB.height;
  switch (orientation(nodeA, nodeB)) {
    case Orientation.Left:
      moveNodeAbsWithChildren(nodeA, right, a.y);
      moveNodeAbsWithChildren(nodeB, tmpX, b.y);
      break;
    case Orientation.Right:
      moveNodeAbsWithChildren(nodeA, b.x, a.y);
      moveNodeAbsWithChildren(nodeB, otherRight, b.y);
      break;
    case Orientation.Top:
      moveNodeAbsWithChildren(nodeA, a.x, bottom);
      moveNodeAbsWithChildren(nodeB, b.x, tmpY);
      break;
    case Orientation.Bottom:
      moveNodeAbsWithChildren(nodeA, a.x, b.y);
      moveNodeAbsWithChildren(nodeB, b.x, otherBottom);
      break;
    case Orientation.TopLeft:
      moveNodeAbsWithChildren(nodeA, right, bottom);
      moveNodeAbsWithChildren(nodeB, tmpX, tmpY);
      break;
    case Orientation.TopRight:
      moveNodeAbsWithChildren(nodeA, b.x, bottom);
      moveNodeAbsWithChildren(nodeB, otherRight, tmpY);
      break;
    case Orientation.BottomLeft:
      moveNodeAbsWithChildren(nodeA, right, b.y);
      moveNodeAbsWithChildren(nodeB, tmpX, otherBottom);
      break;
    case Orientation.BottomRight:
      moveNodeAbsWithChildren(nodeA, b.x, b.y);
      moveNodeAbsWithChildren(nodeB, otherRight, otherBottom);
      break;
    case Orientation.NONE:
      break;
  }
}

/** Go's `swapNeighbourhood`: how many of a node's nearest siblings `swapOptimize` tries. */
export const SWAP_NEIGHBOURHOOD = 6;

/** Can `swapOptimize` move this node at all: not in a tree or hierarchy, not fixed. */
function isSwappable(g: Graph, node: Node): boolean {
  return node.hierarchy === undefined && node.fixedTopLeft === undefined && !g.nodeToTree.has(node);
}

/**
 * Go's `nearestSwapCandidates`: the at most `k` siblings that can swap with `node` (placed,
 * not `node`, not in a tree or hierarchy, not fixed) whose centres are nearest to its centre
 * (squared distance, ties in sibling order), in sibling order.
 */
export function nearestSwapCandidates(
  g: Graph,
  node: Node,
  siblings: readonly (Node | undefined)[],
  k: number
): Node[] {
  const out: Node[] = [];
  const topLeft = node.topLeft;
  if (topLeft === undefined || k <= 0) return out;
  const limit = Math.min(k, SWAP_NEIGHBOURHOOD);
  const nearest: { index: number; distance: number }[] = [];
  const cx = topLeft.x + node.width / 2;
  const cy = topLeft.y + node.height / 2;
  siblings.forEach((sibling, i) => {
    if (sibling === node || sibling?.topLeft === undefined || !isSwappable(g, sibling)) return;
    const dx = sibling.topLeft.x + sibling.width / 2 - cx;
    const dy = sibling.topLeft.y + sibling.height / 2 - cy;
    let distance = dx * dx + dy * dy;
    if (Number.isNaN(distance)) distance = Infinity;
    insertNearest(nearest, limit, { index: i, distance });
  });
  // Back to sibling order.
  nearest.sort((a, b) => a.index - b.index);
  for (const c of nearest) out.push(siblings[c.index] as Node);
  return out;
}

/**
 * Inserts `c` into `nearest`, kept sorted by distance and at most `limit` long; a later
 * candidate at an equal distance goes after the earlier ones.
 */
function insertNearest(
  nearest: { index: number; distance: number }[],
  limit: number,
  c: { index: number; distance: number }
): void {
  if (nearest.length >= limit) {
    const last = nearest[limit - 1] as { distance: number };
    if (!(c.distance < last.distance)) return;
    nearest.pop();
  }
  let j = nearest.length;
  while (j > 0 && c.distance < (nearest[j - 1] as { distance: number }).distance) j--;
  nearest.splice(j, 0, c);
}

const SWAP_LENGTH: EdgeLengthOptions = {
  edgeAbductions: undefined,
  includeNodeSizes: true,
  enforceMinimumGap: false,
  penalizeDirection: true,
};

/** The scores of one trial position: the node's own cost, the graph's length and crossings. */
interface Trial {
  l1: number;
  globalL: number;
  crossings: number;
}

/** What one `swapOptimize` pass shares between its nodes. */
interface SwapRun {
  g: Graph;
  txn: Transaction;
  scores: EdgeLengthSession;
  symmetryCost: number;
}

/** Go's `measure` closure: the node's edge length and column crossings, less its symmetry. */
function measure(run: SwapRun, n: Node): number {
  let l = nodeEdgeLength(n, SWAP_LENGTH);
  const crossingCost = columnCrossingCost(n, undefined);
  const symmetry = nodeSymmetry(n, undefined);
  l += crossingCost;
  l -= symmetry * run.symmetryCost * n.edges.length;
  return l;
}

/** Commits `swap`, scores it and rolls it back; zeros when the swap was rejected. */
function trySwap(run: SwapRun, node: Node, swap: () => void): Trial {
  const { txn } = run;
  addOp(txn, swap);
  const trial: Trial = { l1: 0, globalL: 0, crossings: 0 };
  const rejection = commitTransaction(txn);
  if (rejection === undefined) {
    try {
      trial.l1 = measure(run, node);
      trial.globalL = run.scores.edgeLength();
      trial.crossings = run.scores.graphEdgeCrossings();
    } catch (error) {
      rollbackTransaction(txn);
      clearTransaction(txn);
      throw error;
    }
  }
  rollbackTransaction(txn);
  clearTransaction(txn);
  return trial;
}

/** The node's scores before any swap, and the best swap found so far. */
interface SwapChoice {
  current: Trial;
  bestLength: number;
  bestSmart: boolean;
  best: Node | undefined;
}

/** Whether `trial` beats the node's position and the best swap; `local` also asks its own cost. */
function improves(choice: SwapChoice, trial: Trial, local: boolean): boolean {
  return (
    trial.crossings <= choice.current.crossings &&
    (!local || precisionCompare(trial.l1, choice.current.l1, PRECISION) < 0) &&
    precisionCompare(trial.globalL, choice.current.globalL, PRECISION) < 0 &&
    precisionCompare(trial.globalL, choice.bestLength, PRECISION) < 0
  );
}

function take(choice: SwapChoice, trial: Trial, smart: boolean, candidate: Node): void {
  choice.bestLength = trial.globalL;
  choice.bestSmart = smart;
  choice.best = candidate;
}

/**
 * Whether the smart swap's score wins over the plain swap's: the one that is not 0 (rejected),
 * or the lower; on a tie, `tieSmart`.
 */
function prefersSmart(plainScore: number, smartScore: number, tieSmart: boolean): boolean {
  if (smartScore === 0) return false;
  if (plainScore === 0) return true;
  const order = precisionCompare(smartScore, plainScore, PRECISION);
  return order < 0 || (tieSmart && order === 0);
}

/**
 * The decision of Go's `swapOptimize` between the plain swap and the smart swap of one
 * candidate. A score of 0 means the swap was rejected. The node's own costs decide; when both
 * are 0 (a container's own cost is 0) the graph's lengths decide, and then the node's own cost
 * is not asked to improve.
 */
function chooseSwap(choice: SwapChoice, plain: Trial, smart: Trial, candidate: Node): void {
  if (plain.globalL === 0 && smart.globalL === 0) return;
  const local = plain.l1 !== 0 || smart.l1 !== 0;
  // Go keeps the plain swap on a tie of the node's costs, and the smart one on a tie of lengths.
  const useSmart = local
    ? prefersSmart(plain.l1, smart.l1, false)
    : prefersSmart(plain.globalL, smart.globalL, true);
  const trial = useSmart ? smart : plain;
  if (improves(choice, trial, local)) take(choice, trial, useSmart, candidate);
}

/** One node of Go's `swapOptimize` loop. Reports whether it swapped. */
function swapNode(run: SwapRun, node: Node): boolean {
  const { g, txn } = run;
  if (!isSwappable(g, node)) return false;
  if (node.edges.length === 0 && !hasLeakyEdge(node)) return false;
  const current: Trial = {
    globalL: run.scores.edgeLengthBase(),
    l1: measure(run, node),
    crossings: run.scores.graphEdgeCrossings(),
  };
  const choice: SwapChoice = { current, bestLength: Infinity, bestSmart: false, best: undefined };
  // Only the nearest siblings are tried: a swap with a distant node rarely shortens the
  // edges, and each trial validates the graph twice.
  const siblings = g.containers.get(node.container) ?? [];
  for (const candidate of nearestSwapCandidates(g, node, siblings, SWAP_NEIGHBOURHOOD)) {
    const plain = trySwap(run, node, () => swapPositions(node, candidate));
    const smart = trySwap(run, node, () => smartSwapPositions(node, candidate));
    chooseSwap(choice, plain, smart, candidate);
  }
  const best = choice.best;
  if (best === undefined) return false;
  const smart = choice.bestSmart;
  addOp(txn, () => (smart ? smartSwapPositions(node, best) : swapPositions(node, best)));
  const rejection = commitTransaction(txn);
  if (rejection !== undefined) throw new Error(rejection);
  clearTransaction(txn);
  updateTransactionState(txn);
  return true;
}

/** Go's `swapOptimize`: swaps node positions where that lowers the placement cost. */
export function swapOptimize(ctx: RunContext, nodes: readonly Node[], g: Graph): boolean {
  const txn = newRequestTransaction(g, ctx, { affectContainers: true, stableStructure: true });
  // Only positions change while swaps are tried, so the session re-evaluates only the terms a
  // trial can change; its results are those of `edgeLength` and `graphEdgeCrossings`.
  const scores = newEdgeLengthSession(g, SWAP_LENGTH);
  const run: SwapRun = { g, txn, scores, symmetryCost: g.cellSize };
  let swapMade = false;
  try {
    for (const node of nodes) {
      if (swapNode(run, node)) swapMade = true;
    }
  } finally {
    scores.close();
    releaseTransaction(txn);
  }
  return swapMade;
}
