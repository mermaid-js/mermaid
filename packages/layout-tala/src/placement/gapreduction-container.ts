// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/placement/gapreduction.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/placement/gapreduction.go (d2 411e9ce52): the
// last part of `reduceGapToNeighbors`, which moves a node that is not fixed to the side of its
// container.
// cspell:ignore gapreduction

import { PRECISION, precisionCompare } from '../geo/precision.ts';
import type { Point } from '../geo/point.ts';
import { GoPanic } from '../go-runtime/panic.ts';
import {
  addOp,
  clearTransaction,
  commitTransaction,
  newRequestTransaction,
  rollbackTransaction,
  updateTransactionState,
} from '../layoutgraph/index.ts';
import type { Transaction } from '../layoutgraph/index.ts';
import { containerPadding, innerBox } from '../layoutgraph/node-fit.ts';
import { moveNodeWithChildren } from '../layoutgraph/node-overlap.ts';
import { owningContainer } from '../layoutgraph/node.ts';
import type { Node } from '../layoutgraph/node.ts';
import type { RunContext } from '../layoutgraph/run-context.ts';
import { edgeLength, IDEAL_GAP_SIZE } from '../placementcost/index.ts';
import type { EdgeLengthOptions } from '../placementcost/index.ts';
import { LARGE_GAP_THRESHOLD } from './tuning.ts';
import { graphOf } from '../layoutgraph/node-deref.ts';

/** The edge length `reduceGapToNeighbors` measures, with Go's options. */
export const GAP_EDGE_LENGTH_OPTIONS: EdgeLengthOptions = {
  edgeAbductions: undefined,
  includeNodeSizes: true,
  enforceMinimumGap: false,
  penalizeDirection: false,
};

/** What the parts of `reduceGapToNeighbors` share: Go's locals. */
export interface GapRun {
  ctx: RunContext;
  txn: Transaction | undefined;
  newEdgeLength: number;
  isHorizontal: boolean;
  forwards: boolean;
}

/** Go's "make the transaction, or clear it and move its rollback point" step. */
export function readyTransaction(run: GapRun, node: Node): Transaction {
  if (run.txn === undefined) {
    const graph = node.graph;
    if (graph === undefined) throw new GoPanic(`TALA node ${String(node.id)} has no graph`);
    run.txn = newRequestTransaction(graph, run.ctx, { affectContainers: true });
  } else {
    clearTransaction(run.txn);
    updateTransactionState(run.txn);
  }
  return run.txn;
}

/** The edge length now; Go rolls the transaction back when measuring fails. */
function measureOrRollback(txn: Transaction, node: Node): number {
  try {
    return edgeLength(graphOf(node), GAP_EDGE_LENGTH_OPTIONS);
  } catch (error) {
    rollbackTransaction(txn);
    throw error;
  }
}

/** The node's free room to its container's inner side, ahead along the axis. */
function gapToSide(run: GapRun, node: Node, container: Node): number {
  const box = innerBox(container);
  const tl = node.topLeft as Point;
  if (run.isHorizontal) {
    return run.forwards ? box.topLeft.x + box.width - (tl.x + node.width) : tl.x - box.topLeft.x;
  }
  return run.forwards ? box.topLeft.y + box.height - (tl.y + node.height) : tl.y - box.topLeft.y;
}

/** The move that keeps the container's padding on that side. */
function deltaToSide(run: GapRun, node: Node, container: Node, gapSize: number): number {
  const padding = containerPadding(graphOf(node), container, true);
  let delta = gapSize;
  if (run.isHorizontal) delta -= run.forwards ? padding.right : padding.left;
  else delta -= run.forwards ? padding.bottom : padding.top;
  return run.forwards ? delta : -delta;
}

/** Part of `leastDistanceAhead`: the room to an ideal gap before a sibling that starts ahead. */
function gapForwards(otherStart: number, nodeEnd: number): number | undefined {
  const v = otherStart - IDEAL_GAP_SIZE;
  return v > nodeEnd ? v - nodeEnd : undefined;
}

/** Part of `leastDistanceAhead`: the room to an ideal gap after a sibling that ends behind. */
function gapBackwards(otherEnd: number, nodeStart: number): number | undefined {
  const v = otherEnd + IDEAL_GAP_SIZE;
  return v < nodeStart ? nodeStart - v : undefined;
}

/** Part of `leastDistanceAhead`: the distance to an ideal gap from `otherNode`, if it is ahead. */
function distanceAhead(run: GapRun, node: Node, tl: Point, otherNode: Node): number | undefined {
  const other = otherNode.topLeft as Point;
  if (run.isHorizontal) {
    return run.forwards
      ? gapForwards(other.x, tl.x + node.width)
      : gapBackwards(other.x + otherNode.width, tl.x);
  }
  return run.forwards
    ? gapForwards(other.y, tl.y + node.height)
    : gapBackwards(other.y + otherNode.height, tl.y);
}

/**
 * The least distance to an ideal gap before a sibling ahead. If moving to the side of the
 * container obstructs something, the node can still move to an ideal gap from the next thing
 * on that axis.
 */
function leastDistanceAhead(run: GapRun, node: Node): number {
  let leastDistance = Infinity;
  const tl = node.topLeft as Point;
  for (const otherNode of graphOf(node).containers.get(owningContainer(node)) ?? []) {
    if (node === otherNode) continue;
    const distance = distanceAhead(run, node, tl, otherNode);
    if (distance !== undefined && distance < leastDistance) leastDistance = distance;
  }
  return leastDistance;
}

/** Holds the node and the move that the transaction's operation reads, as Go's closure does. */
interface SideMove {
  node: Node;
  delta: number;
}

function addSideMove(run: GapRun, txn: Transaction, move: SideMove): void {
  const isHorizontal = run.isHorizontal;
  addOp(txn, () => {
    if (isHorizontal) moveNodeWithChildren(move.node, move.delta, 0);
    else moveNodeWithChildren(move.node, 0, move.delta);
  });
}

/**
 * Commits the move and keeps it only if it shortens the edges. Returns whether it was rolled
 * back; `clearOnKeep` is Go's second attempt, which also clears and moves the rollback point.
 */
function commitSideMove(run: GapRun, txn: Transaction, node: Node, clearOnKeep: boolean): boolean {
  if (commitTransaction(txn) !== undefined) return true;
  const movedEdgeLength = measureOrRollback(txn, node);
  if (precisionCompare(movedEdgeLength, run.newEdgeLength, PRECISION) >= 0) {
    rollbackTransaction(txn);
    return true;
  }
  run.newEdgeLength = movedEdgeLength;
  if (clearOnKeep) {
    clearTransaction(txn);
    updateTransactionState(txn);
  }
  return false;
}

/** One level of the climb: moves `move.node` to its container's side if that helps. */
function moveToSide(run: GapRun, move: SideMove): void {
  const node = move.node;
  const container = node.container;
  if (container === undefined) throw new GoPanic('TALA gap reduction lost the container');
  const gapSize = gapToSide(run, node, container);
  move.delta = deltaToSide(run, node, container, gapSize);
  if (!(gapSize > LARGE_GAP_THRESHOLD * graphOf(node).cellSize && move.delta !== 0)) return;
  const txn = readyTransaction(run, node);
  addSideMove(run, txn, move);
  if (!commitSideMove(run, txn, node, false)) return;
  clearTransaction(txn);
  const leastDistance = leastDistanceAhead(run, node);
  if (leastDistance === Infinity) return;
  move.delta = run.forwards ? leastDistance : -leastDistance;
  addSideMove(run, txn, move);
  commitSideMove(run, txn, node, true);
}

/**
 * The container-side step of Go's `reduceGapToNeighbors`: moves the node, then each of its
 * containers up to the level of `nearestAhead`, towards the side of its container.
 */
export function moveTowardsContainerSide(run: GapRun, start: Node, nearestAhead: Node): void {
  if (
    start.container === undefined ||
    start.container === nearestAhead.container ||
    start.fixedTopLeft !== undefined
  ) {
    return;
  }
  const move: SideMove = { node: start, delta: 0 };
  while (owningContainer(move.node) !== owningContainer(nearestAhead)) {
    moveToSide(run, move);
    const next = owningContainer(move.node);
    if (next === undefined) throw new GoPanic('TALA gap reduction climbed past the root');
    move.node = next;
    if (next.container === undefined) break;
  }
}
