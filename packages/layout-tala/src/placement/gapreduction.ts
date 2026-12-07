// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/placement/gapreduction.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/placement/gapreduction.go (d2 411e9ce52):
// `gapNormalizationOptions`, `gapReductionOptions`, `gapNormalization`, `gapReductionPrelude`
// and `reduceGapToNeighbors` up to its container-side step. The neighbour searches are in
// gapreduction-between.ts and the container-side step in gapreduction-container.ts.
// cspell:ignore gapreduction noops replayable

import type { Point } from '../geo/point.ts';
import { computeCellSize } from '../layoutgraph/graph-cell-size.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import {
  addOp,
  captureTransactionPlacementCosts,
  clearTransaction,
  cloneGeometryTransaction,
  commitTransaction,
  NON_IMPROVING_CANDIDATE,
  releaseTransaction,
  updateTransactionState,
} from '../layoutgraph/index.ts';
import type { CandidateRejection, Transaction } from '../layoutgraph/index.ts';
import { compareEntityIds } from '../layoutgraph/id.ts';
import { syncClusters } from '../layoutgraph/cluster-geometry.ts';
import { isDescendantOf, nearestSharedAncestor } from '../layoutgraph/node-geometry.ts';
import { translate } from '../layoutgraph/node-overlap.ts';
import { isBlocked } from '../layoutgraph/node-routing.ts';
import { owningContainer } from '../layoutgraph/node.ts';
import type { Node } from '../layoutgraph/node.ts';
import { connectedNodeSet } from '../layoutgraph/connected-set.ts';
import { graphFixedNodes } from '../layoutgraph/node-fit-placement.ts';
import { ensureTransactionWorkGuard } from '../layoutgraph/run-context.ts';
import type { RunContext } from '../layoutgraph/run-context.ts';
import { syncSequences } from '../layoutgraph/sequence-geometry.ts';
import { edgeLength, IDEAL_GAP_SIZE } from '../placementcost/index.ts';
import type { WorkGuard } from '../limits/work.ts';
import { compareNumbers } from '../go-sort/index.ts';
import { sortFunc } from '../xsort/index.ts';
import {
  axisIsHorizontal,
  axisValid,
  traversalDirectionIsForward,
  traversalDirectionOpposite,
  traversalDirectionValid,
} from './axis.ts';
import type { LayoutAxis, TraversalDirection } from './axis.ts';
import { GapNoopReplay } from './gap-noop-replay.ts';
import { nearestBetweenConnected, nearestConnectedAhead } from './gapreduction-between.ts';
import {
  GAP_EDGE_LENGTH_OPTIONS,
  moveTowardsContainerSide,
  readyTransaction,
} from './gapreduction-container.ts';
import type { GapRun } from './gapreduction-container.ts';
import { LARGE_GAP_THRESHOLD } from './tuning.ts';
import { graphOf } from '../layoutgraph/node-deref.ts';

/** Go's `gapNormalizationOptions`. */
export interface GapNormalizationOptions {
  axis: LayoutAxis;
  direction: TraversalDirection;
  costTxn: Transaction | undefined;
  /**
   * The no-op replay state, carried across passes that use the same transaction with nothing
   * else changing the graph between them. Unset starts a fresh one.
   */
  noops?: GapNoopReplay | undefined;
}

/** Go's `gapReductionOptions`. */
export interface GapReductionOptions {
  axis: LayoutAxis;
  direction: TraversalDirection;
  attemptRecoverSymmetry: boolean;
  costTxn: Transaction | undefined;
}

/** The commit of one node in `gapNormalization`, after its operation ran. */
function commitGapNode(
  txn: Transaction,
  g: Graph,
  noops: GapNoopReplay,
  guard: WorkGuard,
  operationUnchanged: boolean
): boolean {
  const usedBefore = guard.used;
  addOp(txn, () => undefined);
  let accepted = false;
  if (commitTransaction(txn) === undefined) {
    updateTransactionState(txn);
    accepted = true;
  }
  clearTransaction(txn);
  noops.finish(g, operationUnchanged && accepted, guard.used - usedBefore);
  return accepted;
}

/**
 * Runs the node's operation on a geometry clone of `txn`. A failed operation is committed as
 * an operation that fails the same way, so the commit charges its step, rolls back and throws
 * the same error, as Go's does.
 */
function runGapOperation(
  ctx: RunContext,
  node: Node,
  txn: Transaction,
  candidateTxn: Transaction,
  options: GapReductionOptions
): void {
  let failure: { error: unknown } | undefined;
  try {
    reduceGapToNeighbors(ctx, node, candidateTxn, options);
  } catch (error) {
    failure = { error };
  }
  // The clone is not used again: its own states go back to the graph.
  releaseTransaction(candidateTxn);
  if (failure === undefined) return;
  const { error } = failure;
  addOp(txn, () => {
    throw error;
  });
  commitTransaction(txn);
  // The operation throws, so the commit above always throws.
  throw error;
}

/** What one node of `gapNormalization` reads: Go's locals. */
interface GapNormalizationRun {
  ctx: RunContext;
  txn: Transaction;
  g: Graph;
  options: GapNormalizationOptions;
  noops: GapNoopReplay;
  guard: WorkGuard;
}

/** Part of Go's `gapNormalization`: the axis and the direction must be valid. */
function assertGapNormalizationOptions(options: GapNormalizationOptions): void {
  if (!axisValid(options.axis)) throw new Error('TALA GapNormalization requires an axis');
  if (!traversalDirectionValid(options.direction)) {
    throw new Error('TALA GapNormalization requires a direction');
  }
}

/** Part of Go's `gapNormalization`: the carried no-op replay state, or a fresh one. */
function gapNoops(noops: GapNoopReplay | undefined, guard: WorkGuard): GapNoopReplay {
  if (noops === undefined || (!noops.disabled && noops.guard !== guard)) {
    return new GapNoopReplay(guard);
  }
  return noops;
}

/** Part of Go's `gapNormalization`: the loop body for one node. Returns whether it changed. */
function normalizeGapNode(run: GapNormalizationRun, node: Node): boolean {
  const { ctx, txn, g, options, noops, guard } = run;
  // Whole trees can move towards other nodes, but nothing moves within a tree.
  if (g.nodeToTree.has(node)) return false;
  if (node.hierarchy !== undefined) return false;
  const reductionOptions: GapReductionOptions = {
    axis: options.axis,
    direction: options.direction,
    attemptRecoverSymmetry: true,
    costTxn: options.costTxn,
  };
  // reduceGapToNeighbors starts with this prelude; when it finds no connected node ahead
  // the operation changes nothing (see GapNoopReplay). The prelude fails only where Go
  // panics.
  const preludeNoop = gapReductionPrelude(ctx, node, reductionOptions).nearestAhead === undefined;
  if (preludeNoop && noops.replayable()) {
    noops.replay();
    return true;
  }
  noops.begin(g);
  const candidateTxn = cloneGeometryTransaction(txn);
  // The operation runs here rather than as the outer transaction's operation: the commit
  // would run it first (after charging one step for it) and then check what it left, which
  // the commit below does with an operation that changes nothing, charging that same step.
  if (!preludeNoop) runGapOperation(ctx, node, txn, candidateTxn, reductionOptions);
  const operationUnchanged = preludeNoop || noops.unchangedSinceBegin(g);
  if (operationUnchanged && noops.replayable()) {
    noops.replay();
    return true;
  }
  return commitGapNode(txn, g, noops, guard, operationUnchanged);
}

/**
 * Go's `placement.gapNormalization`: reduces the gaps ahead of each node, the most connected
 * nodes first, so that central nodes pull the isolated ones and not the other way round.
 * Returns whether a commit was accepted.
 */
export function placementGapNormalization(
  ctx: RunContext,
  nodes: readonly Node[],
  txn: Transaction,
  g: Graph,
  options: GapNormalizationOptions
): boolean {
  assertGapNormalizationOptions(options);
  const guard = ensureTransactionWorkGuard(ctx);
  const sortedByConnections = [...nodes];
  sortFunc(sortedByConnections, (a, b) => {
    const order = compareNumbers(b.edges.length, a.edges.length);
    return order !== 0 ? order : compareEntityIds(a.id, b.id);
  });

  let changed = false;
  const noops = gapNoops(options.noops, guard);
  const run: GapNormalizationRun = { ctx, txn, g, options, noops, guard };
  for (const node of sortedByConnections) {
    if (normalizeGapNode(run, node)) changed = true;
  }
  return changed;
}

/** Go's `gapReductionPrelude` result. */
interface GapPrelude {
  isHorizontal: boolean;
  forwards: boolean;
  nearestAhead: Node | undefined;
}

/**
 * Go's `gapReductionPrelude`: the part of `reduceGapToNeighbors` before it can first move a
 * node. It returns the connected node ahead that `reduceGapToNeighbors` would pull; when there
 * is none, `reduceGapToNeighbors` does exactly this and nothing more.
 */
function gapReductionPrelude(
  _ctx: RunContext,
  node: Node,
  options: GapReductionOptions
): GapPrelude {
  if (!axisValid(options.axis)) throw new Error('TALA gap reduction requires an axis');
  if (!traversalDirectionValid(options.direction)) {
    throw new Error('TALA gap reduction requires a direction');
  }
  const isHorizontal = axisIsHorizontal(options.axis);
  const forwards = traversalDirectionIsForward(options.direction);
  // Needed for the partial symmetry.
  const graph = graphOf(node);
  if (graph.cellSize === 0) computeCellSize(graph);
  return {
    isHorizontal,
    forwards,
    nearestAhead: nearestConnectedAhead(node, isHorizontal, forwards),
  };
}

/** Go's `reduceGapToNeighbors` result. */
export interface GapReduction {
  /** The edge length changed. */
  reduced: boolean;
  edgeLength: number;
}

/** Whether `nearestAhead` is fixed or inside a fixed container, so it cannot be pulled. */
function insideFixed(nearestAhead: Node): boolean {
  for (let c = nearestAhead.container; c !== undefined; c = c.container) {
    if (c.fixedTopLeft !== undefined) return true;
  }
  return false;
}

/**
 * The nodes left out of the connected set. A herded node leaves out its siblings herded to the
 * same side: moving them with the connected nodes would break the herd's alignment.
 */
function excludedSiblings(node: Node, nearestAhead: Node): Node[] {
  const excluded = [node];
  const herd = node.herdAssignment;
  if (herd === undefined) return excluded;
  for (const sibling of graphOf(node).containers.get(node.container) ?? []) {
    if (
      sibling === node ||
      sibling.herdAssignment === undefined ||
      isDescendantOf(nearestAhead, sibling)
    ) {
      continue;
    }
    if (sibling.herdAssignment.orientation === herd.orientation) excluded.push(sibling);
  }
  return excluded;
}

/** The nodes that block the way from `node` to `nearestAhead`, outside the connected set. */
function nodesInBetween(
  run: GapRun,
  node: Node,
  nearestAhead: Node,
  connectedNodes: readonly Node[]
): Node[] {
  const between: Node[] = [];
  for (const n of graphOf(node).nodes) {
    if (n === node || n === nearestAhead) continue;
    if (connectedNodes.includes(n)) continue;
    const blocked = run.forwards
      ? isBlocked(n, node, nearestAhead, true, run.isHorizontal)
      : isBlocked(n, nearestAhead, node, true, run.isHorizontal);
    if (blocked) between.push(n);
  }
  return between;
}

/** The gap from the candidate to `nearestAhead` along the axis. */
function gapAhead(run: GapRun, candidate: Node, nearestAhead: Node): number {
  const c = candidate.topLeft as Point;
  const a = nearestAhead.topLeft as Point;
  if (run.isHorizontal) {
    return run.forwards ? a.x - (c.x + candidate.width) : c.x - (a.x + nearestAhead.width);
  }
  return run.forwards ? a.y - (c.y + candidate.height) : c.y - (a.y + nearestAhead.height);
}

/** What one pull of the connected nodes reads. */
interface Pull {
  node: Node;
  connectedNodes: readonly Node[];
  delta: number;
  oldEdgeLength: number;
  options: GapReductionOptions;
  /** Go's `backwardTxn`, made on first use and kept across candidates. */
  backward: { txn: Transaction | undefined };
}

/**
 * Before committing, try to recover symmetry by reducing the gap on the opposite side: if
 * reducing it on b brings c closer, bringing a closer recovers the symmetry. Returns whether
 * that backward run was the best of the three outcomes (forward alone, forward and backward,
 * neither).
 */
function recoverSymmetry(
  run: GapRun,
  txn: Transaction,
  pull: Pull,
  candidateEdgeLength: number
): boolean {
  const backwardTxn = (pull.backward.txn ??= cloneGeometryTransaction(txn));
  clearTransaction(backwardTxn);
  updateTransactionState(backwardTxn);
  const mirroredTxn = cloneGeometryTransaction(backwardTxn);
  addOp(backwardTxn, () => {
    const mirrored = reduceGapToNeighbors(run.ctx, pull.node, mirroredTxn, {
      axis: pull.options.axis,
      direction: traversalDirectionOpposite(pull.options.direction),
      attemptRecoverSymmetry: false,
      costTxn: pull.options.costTxn,
    });
    if (
      mirrored.reduced &&
      mirrored.edgeLength < candidateEdgeLength &&
      mirrored.edgeLength < pull.oldEdgeLength
    ) {
      return undefined;
    }
    return NON_IMPROVING_CANDIDATE;
  });
  return commitTransaction(backwardTxn) === undefined;
}

/** Tries one pull; returns the rejection, or the new edge length when it was accepted. */
function tryPull(
  run: GapRun,
  txn: Transaction,
  pull: Pull
): { rejection: CandidateRejection } | { edgeLength: number } {
  const graph = graphOf(pull.node);
  let candidateEdgeLength = 0;
  addOp(txn, () => {
    for (const n of pull.connectedNodes) {
      if (run.isHorizontal) translate(n, pull.delta, 0);
      else translate(n, 0, pull.delta);
    }
    syncClusters(graph);
    syncSequences(graph);
    candidateEdgeLength = edgeLength(graph, GAP_EDGE_LENGTH_OPTIONS);
    // If the backward commit was accepted, it was the best.
    if (
      pull.options.attemptRecoverSymmetry &&
      recoverSymmetry(run, txn, pull, candidateEdgeLength)
    ) {
      return undefined;
    }
    if (candidateEdgeLength >= pull.oldEdgeLength) return NON_IMPROVING_CANDIDATE;
    return undefined;
  });
  let rejection: CandidateRejection | undefined;
  try {
    rejection = commitTransaction(txn);
  } catch (error) {
    clearTransaction(txn);
    throw error;
  }
  clearTransaction(txn);
  if (rejection !== undefined) return { rejection };
  updateTransactionState(txn);
  return { edgeLength: candidateEdgeLength };
}

/**
 * Part of Go's `reduceGapToNeighbors`: if nearestAhead is less nested, move it only to the
 * candidate's ancestor in its container. That container is always reached: nearestAhead is the
 * outermost connected node.
 */
function ancestorBeside(start: Node, nearestAhead: Node): Node | undefined {
  let candidate: Node | undefined = start;
  while (candidate !== undefined && owningContainer(candidate) !== owningContainer(nearestAhead)) {
    candidate = owningContainer(candidate);
  }
  return candidate;
}

/** Part of Go's `reduceGapToNeighbors`: the pull that leaves an ideal gap, or `undefined`. */
function pullDelta(
  run: GapRun,
  node: Node,
  candidate: Node,
  nearestAhead: Node
): number | undefined {
  const gapSize = gapAhead(run, candidate, nearestAhead);
  if (gapSize <= LARGE_GAP_THRESHOLD * graphOf(node).cellSize) return undefined;
  let delta = IDEAL_GAP_SIZE - gapSize;
  if (!run.forwards) delta = -delta;
  if (delta === 0) return undefined;
  return delta;
}

/** Pulls the nearest node ahead (and what is connected to it) towards the node or a blocker. */
function pullNearestAhead(
  run: GapRun,
  node: Node,
  nearestAhead: Node,
  pull: Omit<Pull, 'delta'>,
  between: readonly Node[]
): void {
  for (const start of [node, ...between]) {
    const candidate = ancestorBeside(start, nearestAhead);
    if (candidate === undefined) continue;
    const delta = pullDelta(run, node, candidate, nearestAhead);
    if (delta === undefined) continue;
    const txn = readyTransaction(run, node);
    const outcome = tryPull(run, txn, { ...pull, delta });
    if ('edgeLength' in outcome) {
      run.newEdgeLength = outcome.edgeLength;
      break;
    }
    // Keep searching after an invalid candidate. A candidate that does not improve cannot
    // get better farther forward.
    if (outcome.rejection === NON_IMPROVING_CANDIDATE) break;
  }
}

/**
 * Go's `placement.reduceGapToNeighbors`: tries to shrink the gap between `node` and the nodes
 * ahead of it. Returns whether it did, and the edge length after.
 *
 * Imagine A above C with a long edge between them, and B beside A, connected to A. If C is
 * pulling, its nearest ahead is A, but moving A and B down fails; the large gap remains, and
 * the best target is B, the node connected to the nearest ahead that is closest to C. If A is
 * pulling, its nearest ahead is C, which cannot move to A; so the sweep finds B, and the gap
 * between C and B is the one to close.
 */
export function reduceGapToNeighbors(
  ctx: RunContext,
  node: Node,
  txn: Transaction | undefined,
  options: GapReductionOptions
): GapReduction {
  const prelude = gapReductionPrelude(ctx, node, options);
  const { isHorizontal, forwards } = prelude;
  let nearestAhead = prelude.nearestAhead;
  if (nearestAhead === undefined) return { reduced: false, edgeLength: 0 };
  // A fixed nearest ahead, or one inside a fixed node, cannot be pulled closer.
  if (insideFixed(nearestAhead)) return { reduced: false, edgeLength: 0 };
  const graph = graphOf(node);
  const excluded = excludedSiblings(node, nearestAhead);
  const sharedContainer = nearestSharedAncestor(node, nearestAhead);
  const nearest = nearestBetweenConnected(nearestAhead, excluded, graph, node, sharedContainer, {
    isHorizontal,
    forwards,
  });
  // Fixed nodes must not keep the search from the real nearest node between (it can be a
  // fixed node's container), but connected nodes move only up to a fixed node.
  excluded.push(...(graphFixedNodes(graph) ?? []));
  const connectedNodes = connectedNodeSet(nearestAhead, excluded, graph);
  if (nearest !== undefined) nearestAhead = nearest;

  if (options.costTxn !== undefined) {
    captureTransactionPlacementCosts(options.costTxn, 'GapNormalizationTransactions');
  }
  const oldEdgeLength = edgeLength(graph, GAP_EDGE_LENGTH_OPTIONS);
  const run: GapRun = { ctx, txn, newEdgeLength: oldEdgeLength, isHorizontal, forwards };
  const between = nodesInBetween(run, node, nearestAhead, connectedNodes);
  const pull: Omit<Pull, 'delta'> = {
    node,
    connectedNodes,
    oldEdgeLength,
    options,
    backward: { txn: undefined },
  };
  pullNearestAhead(run, node, nearestAhead, pull, between);
  moveTowardsContainerSide(run, node, nearestAhead);
  return { reduced: run.newEdgeLength !== oldEdgeLength, edgeLength: run.newEdgeLength };
}
