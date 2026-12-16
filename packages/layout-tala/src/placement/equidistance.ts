// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/placement/equidistance.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/placement/equidistance.go (d2 411e9ce52):
// `Equidistance` and `equidistanceNodeGuarded` (#1472).

import { isHorizontal, isVertical } from '../geo/orientation-methods.ts';
import { PRECISION, precisionCompare } from '../geo/precision.ts';
import { round } from '../go-math/index.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { isTreeSentinel } from '../layoutgraph/graph-placement.ts';
import {
  adjacent,
  isDescendantOf,
  nearestSharedAncestor,
  orientation,
} from '../layoutgraph/node-geometry.ts';
import { moveNodeWithChildren } from '../layoutgraph/node-overlap.ts';
import { allReachableNodesContext } from '../layoutgraph/node-reachability.ts';
import { owningContainer } from '../layoutgraph/node.ts';
import type { Node } from '../layoutgraph/node.ts';
import type { RunContext } from '../layoutgraph/run-context.ts';
import {
  addOp,
  clearTransaction,
  commitTransaction,
  newRequestTransaction,
  releaseTransaction,
  rollbackTransaction,
} from '../layoutgraph/transaction.ts';
import type { Transaction } from '../layoutgraph/transaction.ts';
import { MAX_ENGINE_WORK_UNITS, WorkGuard } from '../limits/work.ts';
import { newEdgeLengthSession } from '../placementcost/index.ts';
import type { EdgeLengthSession } from '../placementcost/index.ts';
import { requireTopLeft } from '../trees/types.ts';
import { restoreNodePositions, snapshotNodePositionsContext } from './types.ts';
import { validate } from '../layoutgraph/topology-preflight.ts';

/** What one `Equidistance` run shares between its nodes. */
interface EquidistanceRun {
  ctx: RunContext;
  g: Graph;
  reachabilityGuard: WorkGuard;
  scores: EdgeLengthSession;
}

/** Runs every node along one axis; reports whether one moved. */
function pass(run: EquidistanceRun, horizontal: boolean): boolean {
  let moved = false;
  for (const n of run.g.nodes) {
    if (equidistanceNodeGuarded(run, n, horizontal)) moved = true;
  }
  return moved;
}

/** Up to five more passes along one axis, until one moves nothing. */
function repeatPasses(run: EquidistanceRun, horizontal: boolean): void {
  for (let i = 0; i < 5; i++) {
    if (!pass(run, horizontal)) break;
  }
}

/**
 * Go's `Equidistance`: centres each node between its nearest neighbours on each side,
 * `A ---- B -- C` becoming `A --- B --- C`. Reports whether a node moved. A failure puts
 * every node back.
 */
export function placementEquidistance(ctx: RunContext, g: Graph): boolean {
  validate('Equidistance', g);
  const originalPositions = snapshotNodePositionsContext('Equidistance', g.nodes);
  let complete = false;
  // Only positions change while nodes are tried, so the session re-evaluates only the terms a
  // move can change; its results are those of `edgeLength`.
  const scores = newEdgeLengthSession(g, {
    edgeAbductions: undefined,
    includeNodeSizes: true,
    enforceMinimumGap: false,
    penalizeDirection: true,
  });
  const run: EquidistanceRun = {
    ctx,
    g,
    reachabilityGuard: new WorkGuard(
      'EquidistanceReachability',
      MAX_ENGINE_WORK_UNITS,
      ctx.renderBudget ?? g.renderBudget
    ),
    scores,
  };
  try {
    let movedHorizontally = false;
    let movedVertically = false;
    for (const n of g.nodes) {
      if (equidistanceNodeGuarded(run, n, true)) movedHorizontally = true;
      if (equidistanceNodeGuarded(run, n, false)) movedVertically = true;
    }
    // Moving one node may give others new symmetries, so the axes that moved run again.
    if (movedHorizontally) repeatPasses(run, true);
    if (movedVertically) repeatPasses(run, false);
    complete = true;
    return movedHorizontally || movedVertically;
  } finally {
    scores.close();
    if (!complete) restoreNodePositions(originalPositions);
  }
}

/** The far side of `node` along the axis, and its near side. */
function far(node: Node, horizontal: boolean): number {
  const t = requireTopLeft(node);
  return horizontal ? t.x + node.width : t.y + node.height;
}

function near(node: Node, horizontal: boolean): number {
  const t = requireTopLeft(node);
  return horizontal ? t.x : t.y;
}

/**
 * The nearest neighbour wholly before `n` and the nearest wholly after it, along the axis;
 * `undefined` when a neighbour is an ancestor or descendant of `n`.
 */
function nearestNeighbours(
  n: Node,
  horizontal: boolean
): { back: Node | undefined; front: Node | undefined } | undefined {
  let back: Node | undefined;
  let front: Node | undefined;
  for (const e of n.edges) {
    const adj = adjacent(n, e);
    if (isDescendantOf(n, adj) || isDescendantOf(adj, n)) return undefined;
    const isBefore = far(adj, horizontal) < near(n, horizontal);
    if (isBefore && (back === undefined || far(adj, horizontal) > far(back, horizontal))) {
      back = adj;
    }
    const isAfter = near(adj, horizontal) > far(n, horizontal);
    if (isAfter && (front === undefined || near(adj, horizontal) < near(front, horizontal))) {
      front = adj;
    }
  }
  return { back, front };
}

/** Either is an ancestor or descendant of the other. */
function related(a: Node, b: Node): boolean {
  return isDescendantOf(a, b) || isDescendantOf(b, a);
}

/** A neighbour of `n` whose reach moves with it: across the axis, apart from the two nearest. */
function movesAlong(
  adj: Node,
  n: Node,
  horizontal: boolean,
  ends: { back: Node; front: Node }
): boolean {
  if (adj === ends.back || adj === ends.front) return false;
  const facing = orientation(adj, n);
  if (horizontal ? !isVertical(facing) : !isHorizontal(facing)) return false;
  return !related(adj, ends.back) && !related(adj, ends.front);
}

/**
 * The nodes that move with `n`: whatever its other neighbours across the axis reach without
 * passing `n` or the two nearest. None when one of them is fixed.
 */
function otherConnectedNodes(
  run: EquidistanceRun,
  n: Node,
  horizontal: boolean,
  ends: { back: Node; front: Node }
): Node[] {
  const otherConnected: Node[] = [];
  for (const e of n.edges) {
    const adj = adjacent(n, e);
    if (!movesAlong(adj, n, horizontal, ends)) continue;
    const reachable = allReachableNodesContext(
      adj,
      { includeContainers: false, includeNears: true, traverseTrees: true },
      new Set([n, ends.back, ends.front]),
      run.reachabilityGuard
    );
    // Go walks the reachable nodes once more here with checks that change nothing.
    for (const reachableN of reachable) {
      if (!otherConnected.includes(reachableN)) otherConnected.push(reachableN);
    }
  }
  if (otherConnected.some((c) => c.fixedTopLeft !== undefined)) return [];
  return otherConnected;
}

/** Climbs from `node` to the outermost container that is still wholly on its side of `n`. */
function climbSide(
  node: Node,
  ancestor: Node | undefined,
  beyond: (container: Node) => boolean
): Node {
  let current = node;
  while (owningContainer(current) !== ancestor) {
    const container = owningContainer(current);
    if (container === undefined || !beyond(container)) break;
    current = container;
  }
  return current;
}

/** Whether `node` may be centred: not in a hierarchy or tree, not a sentinel, not fixed. */
function mayMove(g: Graph, n: Node): boolean {
  return (
    n.hierarchy === undefined &&
    !g.nodeToTree.has(n) &&
    !isTreeSentinel(g, n) &&
    n.fixedTopLeft === undefined
  );
}

/**
 * Go's `equidistanceNodeGuarded`: centres `n` (or its outermost container that holds neither
 * neighbour) between its nearest neighbours along one axis, alone or with what is connected
 * to it, whichever is shorter. Reports whether it moved.
 */
function equidistanceNodeGuarded(run: EquidistanceRun, start: Node, horizontal: boolean): boolean {
  const { g } = run;
  if (!mayMove(g, start)) return false;
  const neighbours = nearestNeighbours(start, horizontal);
  const back = neighbours?.back;
  const front = neighbours?.front;
  if (back === undefined || front === undefined) return false;
  const otherConnected = otherConnectedNodes(run, start, horizontal, { back, front });
  const ancestorBack = nearestSharedAncestor(start, back);
  const ancestorFront = nearestSharedAncestor(start, front);
  // The whole container may have to move.
  let n = start;
  for (;;) {
    const container = owningContainer(n);
    if (container === undefined || isDescendantOf(back, container)) break;
    if (isDescendantOf(front, container)) break;
    n = container;
  }
  // A neighbour's container counts when it lies wholly on that side of `n`.
  const nearestBack = climbSide(
    back,
    ancestorBack,
    (c) => far(c, horizontal) < near(n, horizontal)
  );
  const nearestFront = climbSide(
    front,
    ancestorFront,
    (c) => near(c, horizontal) > far(n, horizontal)
  );
  const size = horizontal ? n.width : n.height;
  const target = round(
    (far(nearestBack, horizontal) + near(nearestFront, horizontal)) / 2 - size / 2
  );
  const diff = target - near(n, horizontal);
  const diffX = horizontal ? diff : 0;
  const diffY = horizontal ? 0 : diff;
  if (diffX === 0 && diffY === 0) return false;
  const originalLength = run.scores.edgeLengthBase();
  const txn = newRequestTransaction(g, run.ctx, { affectContainers: true });
  try {
    const group = [...otherConnected, n];
    return moveToCentre(run, txn, { group, n, originalLength }, { x: diffX, y: diffY });
  } finally {
    releaseTransaction(txn);
  }
}

/** Commits `move`, scores it and rolls it back: the length, or 0 when it was not shorter. */
function trialLength(
  run: EquidistanceRun,
  txn: Transaction,
  originalLength: number,
  move: () => void
): number {
  addOp(txn, move);
  let length = 0;
  if (commitTransaction(txn) === undefined) {
    let newLength: number;
    try {
      newLength = run.scores.edgeLength();
    } catch (error) {
      rollbackTransaction(txn);
      throw error;
    }
    if (precisionCompare(newLength, originalLength, PRECISION) <= 0) length = newLength;
    rollbackTransaction(txn);
  }
  clearTransaction(txn);
  return length;
}

/**
 * The end of Go's `equidistanceNodeGuarded`: tries `n` alone, then with `group` (the other
 * connected nodes and `n`), and commits the shorter.
 */
function moveToCentre(
  run: EquidistanceRun,
  txn: Transaction,
  move: { group: readonly Node[]; n: Node; originalLength: number },
  diff: { x: number; y: number }
): boolean {
  const { group, n, originalLength } = move;
  const moveSolo = (): void => moveNodeWithChildren(n, diff.x, diff.y);
  const moveGroup = (): void => {
    for (const n2 of group) moveNodeWithChildren(n2, diff.x, diff.y);
  };
  const soloMoveLength = trialLength(run, txn, originalLength, moveSolo);
  const connectedMoveLength =
    group.length > 1 ? trialLength(run, txn, originalLength, moveGroup) : 0;
  if (soloMoveLength === 0 && connectedMoveLength === 0) return false;
  addOp(txn, () => {
    if (soloMoveLength === 0 && connectedMoveLength > 0) moveGroup();
    else if (soloMoveLength > 0 && connectedMoveLength === 0) moveSolo();
    else if (precisionCompare(soloMoveLength, connectedMoveLength, PRECISION) < 0) moveSolo();
    else moveGroup();
  });
  const rejection = commitTransaction(txn);
  if (rejection !== undefined) throw new Error(rejection);
  return true;
}
