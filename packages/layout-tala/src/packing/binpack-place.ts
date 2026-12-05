// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/packing/binpack.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/packing/binpack.go (d2 411e9ce52): the greedy
// loop of `packGuarded`, which places the movable subgraphs one after another, each at the
// best of its candidate positions (the loop body, its `evaluate` closure and the final
// commit), and `placementCandidatesGuarded`.

import { newPoint } from '../geo/point.ts';
import type { Point } from '../geo/point.ts';
import type { Edge } from '../layoutgraph/edge.ts';
import { TABLE_NODE_GAP } from '../layoutgraph/geometry-gaps.ts';
import { innerBox } from '../layoutgraph/node-fit.ts';
import { adjacent, isTable, orientation } from '../layoutgraph/node-geometry.ts';
import { translate } from '../layoutgraph/node-overlap.ts';
import type { Node } from '../layoutgraph/node.ts';
import { Orientation } from '../geo/orientation.ts';
import {
  addOp,
  clearTransaction,
  commitTransaction,
  newRequestTransaction,
  releaseTransaction,
  rollbackTransaction,
} from '../layoutgraph/transaction.ts';
import type { CandidateRejection } from '../layoutgraph/errors.ts';
import type { Transaction } from '../layoutgraph/transaction.ts';
import type { WorkGuard } from '../limits/work.ts';
import { SUBGRAPH_PADDING } from './binpack-constants.ts';
import {
  blocksRoutesWithDeltasGuarded,
  estimateRouteSegments,
  routedEdgeSegments,
} from './binpack-segments.ts';
import type { SmallestDeltas } from './binpack-segments.ts';
import { originalTopLeft, PointSet } from './binpack-state.ts';
import type { PackLevel } from './binpack-state.ts';
import { packBoundingBox, packFixedBoundingBox, packNodeBoundingBox } from './bounds.ts';
import { prepareCandidateOrdering } from './candidate-order.ts';
import type { PackTrial } from './candidate-order.ts';
import {
  binPackHierarchyBoxes,
  binPackIsDescendantOf,
  binPackPointInHierarchy,
  binPackSmallestDeltas,
} from './guard.ts';
import type { BinPackHierarchyBox } from './guard.ts';
import {
  compareScores,
  frameForCandidates,
  frameScore,
  sameScore,
  usableScore,
  WORST_PACKING_SCORE,
} from './score.ts';
import type { PackingFrame, PackingScore } from './score.ts';

/** Part of Go's `placementCandidatesGuarded`: the points round one node of the container. */
function nodeCandidates(n: Node, edgesPlaced: boolean, out: Point[], guard: WorkGuard): void {
  const topLeft = n.topLeft as Point;
  const sideDelta = isTable(n) ? TABLE_NODE_GAP : SUBGRAPH_PADDING;
  const right = newPoint(topLeft.x + n.width + sideDelta, topLeft.y);
  const bottom = newPoint(topLeft.x, topLeft.y + n.height + SUBGRAPH_PADDING);
  const bottomRight = newPoint(topLeft.x + n.width + sideDelta, topLeft.y + n.height);
  if (edgesPlaced) {
    out.push(right, bottom, bottomRight);
    return;
  }
  // Leave out the points that are likely to obstruct.
  let hasRight = false;
  let hasBottom = false;
  let hasBottomRight = false;
  for (const e of n.edges) {
    guard.step();
    const o = orientation(n, adjacent(n, e));
    if (o === Orientation.Left) hasRight = true;
    else if (o === Orientation.Top) hasBottom = true;
    else if (o === Orientation.TopLeft) hasBottomRight = true;
    // Go's `break` (after its `switch`) leaves the loop: no more edges are charged.
    if (hasRight && hasBottom && hasBottomRight) break;
  }
  if (!hasRight) out.push(right);
  if (!hasBottom) out.push(bottom);
  if (!hasBottomRight) out.push(bottomRight);
}

/**
 * Go's `placementCandidatesGuarded`: the points where more subgraphs may be packed beside
 * `nodes`: round the corners of their bounds, and with `considerWithin` also round each node
 * of the container (inside the bounds). Points that would move into another container are
 * left out.
 */
export function placementCandidatesGuarded(
  nodes: readonly Node[],
  root: Node | undefined,
  considerWithin: boolean,
  edgesPlaced: boolean,
  guard: WorkGuard
): Point[] {
  const candidates: Point[] = [];
  const inContainer: Node[] = [];
  for (const n of nodes) {
    guard.step();
    if (n.container !== root) continue;
    inContainer.push(n);
    if (considerWithin) nodeCandidates(n, edgesPlaced, candidates, guard);
  }
  const { tl, br } = packFixedBoundingBox(inContainer, guard);
  candidates.push(
    newPoint(br.x, tl.y),
    newPoint(br.x, br.y),
    newPoint(tl.x, br.y),
    newPoint(br.x + SUBGRAPH_PADDING, tl.y),
    newPoint(br.x + SUBGRAPH_PADDING, br.y),
    newPoint(tl.x, br.y + SUBGRAPH_PADDING)
  );
  return candidates;
}

/** The candidate positions of one subgraph, deduplicated where Go deduplicates them. */
interface Candidates {
  list: Point[];
  set: PointSet;
}

function addCandidate(c: Candidates, p: Point): void {
  if (c.set.has(p)) return;
  c.list.push(p);
  c.set.add(p);
}

/** Part of Go's loop body: the root's top left and the points round every packed subgraph. */
function packedCandidates(
  level: PackLevel,
  hierarchyBoxes: readonly BinPackHierarchyBox[]
): { candidates: Candidates; packedTL: Point } {
  const { guard } = level.run;
  const candidates: Candidates = { list: [], set: new PointSet() };
  addCandidate(candidates, newPoint(level.rootTL.x, level.rootTL.y));
  const packedTL = { x: Infinity, y: Infinity };
  for (const ns of level.packed) {
    guard.step();
    const { tl } = packBoundingBox(ns, guard);
    packedTL.x = Math.min(packedTL.x, tl.x);
    packedTL.y = Math.min(packedTL.y, tl.y);
    const canPlaceWithin = (ns[0] as Node).hierarchy === undefined;
    const points = placementCandidatesGuarded(
      ns,
      level.root,
      canPlaceWithin,
      level.edgesPlaced,
      guard
    );
    for (const p of points) {
      guard.step();
      if (level.occupied.has(p)) continue;
      if (binPackPointInHierarchy(hierarchyBoxes, p, guard)) continue;
      addCandidate(candidates, p);
    }
  }
  return { candidates, packedTL };
}

/** What one subgraph's candidates are evaluated against. */
interface Placement {
  level: PackLevel;
  txn: Transaction;
  currPacking: Node[];
  currTL: Point;
  packedWithCurr: Node[];
  candidateFrame: PackingFrame;
  hierarchyBoxes: readonly BinPackHierarchyBox[];
  packedDeltas: SmallestDeltas;
}

/** Part of Go's `evaluate`: whether the packed children still fit the root's inside. */
function fitsRoot(p: Placement): boolean {
  const { root, run } = p.level;
  if (root === undefined) return true;
  const packedInContainer: Node[] = [];
  for (const n of p.packedWithCurr) {
    run.guard.step();
    if (n.container === root) packedInContainer.push(n);
  }
  const { tl, br } = packBoundingBox(packedInContainer, run.guard);
  const inside = innerBox(root);
  return !(br.x - tl.x > inside.width || br.y - tl.y > inside.height);
}

/** Part of Go's `evaluate`: no node goes into the bounds of a placed hierarchy. */
function entersHierarchy(p: Placement): boolean {
  if (p.level.edgesPlaced) return false;
  const { guard } = p.level.run;
  for (const n of p.currPacking) {
    const { tl, br } = packNodeBoundingBox(n, undefined, guard);
    // Go scans for both corners, then tests them.
    const topLeftInside = binPackPointInHierarchy(p.hierarchyBoxes, tl, guard);
    const bottomRightInside = binPackPointInHierarchy(p.hierarchyBoxes, br, guard);
    if (topLeftInside || bottomRightInside) return true;
  }
  return false;
}

/** The operation that translates the subgraph so that its top left is at `to`. */
function translateTo(p: Placement, to: Point): void {
  const offsetX = to.x - p.currTL.x;
  const offsetY = to.y - p.currTL.y;
  for (const n of p.currPacking) {
    p.level.run.guard.step();
    translate(n, offsetX, offsetY);
  }
}

/**
 * A commit, with Go's `checkCanceled` after a commit that fails with another error than a
 * rejection: Go charges one more unit before it returns the error (the unit's own limit error
 * when that one does not fit).
 */
function commitFailingAsGo(txn: Transaction, guard: WorkGuard): CandidateRejection | undefined {
  try {
    return commitTransaction(txn);
  } catch (error) {
    guard.step();
    throw error;
  }
}

/**
 * Go's `evaluate` closure: commits the subgraph's translation to `to` and runs the checks
 * after it; for a valid position, the packing's score there. The transaction is rolled back
 * either way.
 */
function evaluate(p: Placement, to: Point): PackingScore | undefined {
  const { txn, level } = p;
  clearTransaction(txn);
  addOp(txn, () => translateTo(p, to));
  // A rejected candidate is not valid. (Go would like to catch an overlap with the root
  // before the commit.)
  if (commitFailingAsGo(txn, level.run.guard) !== undefined) return undefined;
  try {
    // A container may not grow.
    if (!fitsRoot(p) || entersHierarchy(p)) return undefined;
    const blocked = blocksRoutesWithDeltasGuarded(
      level.run.g,
      p.currPacking,
      level.packed,
      level.packedSegments,
      p.packedDeltas,
      level.run.guard
    );
    if (blocked) return undefined;
    return frameScore(p.candidateFrame, p.packedWithCurr, level.run.guard);
  } finally {
    rollbackTransaction(txn);
  }
}

/**
 * Go's choice of a position: the valid candidate with the lowest score, the first in
 * candidate order among equal scores. With the ordering, candidates certain to be rejected
 * are dropped and the rest visited by ascending score; the first valid one is the choice.
 */
function chooseCandidate(p: Placement, candidates: readonly Point[]): Point | undefined {
  const { level } = p;
  const trial = {
    txn: p.txn,
    g: level.run.g,
    candidates,
    currPacking: p.currPacking,
    currTL: p.currTL,
    packedWithCurr: p.packedWithCurr,
    frame: p.candidateFrame,
  };
  if (prepareCandidateOrdering(level.run.ordering, trial, level.run.guard)) {
    const choice = orderedChoice(p, candidates);
    if (choice.settled) return choice.candidate;
  }
  return plainChoice(p, candidates);
}

/**
 * The ordered visit: the first valid candidate by ascending score. Not settled when a valid
 * candidate's score after the commit is not the score of the same translated geometry, which
 * Go does not expect; the plain loop then chooses.
 */
function orderedChoice(
  p: Placement,
  candidates: readonly Point[]
): { settled: boolean; candidate: Point | undefined } {
  const { guard, ordering } = p.level.run;
  for (const k of ordering.order) {
    const kept = ordering.trials[k] as PackTrial;
    guard.step();
    const candidate = candidates[kept.index] as Point;
    const score = evaluate(p, candidate);
    if (score === undefined) continue;
    if (!sameScore(score, kept.score)) return { settled: false, candidate: undefined };
    return { settled: true, candidate };
  }
  return { settled: true, candidate: undefined };
}

/** The plain loop: every candidate committed, the lowest usable score kept. */
function plainChoice(p: Placement, candidates: readonly Point[]): Point | undefined {
  const { guard } = p.level.run;
  let bestScore: PackingScore = WORST_PACKING_SCORE;
  let best: Point | undefined;
  for (const candidate of candidates) {
    guard.step();
    const score = evaluate(p, candidate);
    if (score !== undefined && usableScore(score) && compareScores(score, bestScore) < 0) {
      bestScore = score;
      best = candidate;
    }
  }
  return best;
}

/** The commit of the chosen position: the subgraph moves there, its routes with it. */
function commitChoice(p: Placement, best: Point): void {
  const { txn, level } = p;
  const { guard } = level.run;
  clearTransaction(txn);
  addOp(txn, () => {
    translateTo(p, best);
    if (!level.edgesPlaced) return;
    const moved = new Set<Edge>();
    for (const n of p.currPacking) {
      guard.step();
      moveRoutesWith(level, n, moved);
    }
  });
  const rejection = commitFailingAsGo(txn, guard);
  if (rejection !== undefined) {
    // Go returns the rejection as the stage's error, after its `checkCanceled` step.
    guard.step();
    throw new Error(rejection);
  }
  // The transaction is not used again.
  releaseTransaction(txn);
}

/**
 * Moves the routes of `n`'s edges not moved yet by `n`'s displacement from where it was
 * before the level was packed.
 */
export function moveRoutesWith(level: PackLevel, n: Node, moved: Set<Edge>): void {
  const { guard } = level.run;
  const was = originalTopLeft(level, n);
  for (const e of n.edges) {
    guard.step();
    if (moved.has(e)) continue;
    moved.add(e);
    const at = n.topLeft as Point;
    for (const point of e.points) {
      guard.step();
      point.x += at.x - was.x;
      point.y += at.y - was.y;
    }
  }
}

/**
 * Adds the edges of the nodes of `nodes` inside the root to `edges`, each once (Go's `unique`
 * loops).
 */
export function collectEdgesInsideRoot(
  level: PackLevel,
  nodes: readonly Node[],
  found: { edges: Edge[]; unique: Set<Edge> }
): void {
  const { guard } = level.run;
  for (const n of nodes) {
    guard.step();
    if (n === level.root || !binPackIsDescendantOf(n, level.root, guard)) continue;
    for (const e of n.edges) {
      guard.step();
      if (found.unique.has(e)) continue;
      found.unique.add(e);
      found.edges.push(e);
    }
  }
}

/** The nodes of `nodes` inside the root (Go's `filtered` loops). */
function nodesInsideRoot(level: PackLevel, nodes: readonly Node[]): Node[] {
  const { guard } = level.run;
  const filtered: Node[] = [];
  for (const n of nodes) {
    guard.step();
    if (n === level.root) continue;
    if (binPackIsDescendantOf(n, level.root, guard)) filtered.push(n);
  }
  return filtered;
}

/** Adds the routed segments of `edges` to the packed segments, horizontal ones first. */
export function addRoutedSegments(level: PackLevel, edges: readonly Edge[]): void {
  const { guard } = level.run;
  const horizontal = routedEdgeSegments(edges, true, guard);
  const vertical = routedEdgeSegments(edges, false, guard);
  for (const s of [...horizontal, ...vertical]) {
    guard.step();
    level.packedSegments.push(s);
  }
}

/** Adds the estimated route segments of `nodes` inside the root to the packed segments. */
export function addEstimatedSegments(
  level: PackLevel,
  nodes: readonly Node[],
  deltas: SmallestDeltas
): void {
  const { guard } = level.run;
  const filtered = nodesInsideRoot(level, nodes);
  for (const segment of estimateRouteSegments(filtered, level.run.g, deltas, guard)) {
    guard.step();
    level.packedSegments.push(segment);
  }
}

/** Part of Go's loop body: the subgraph and what its candidates are evaluated against. */
function newPlacement(
  level: PackLevel,
  currPacking: Node[],
  hierarchyBoxes: readonly BinPackHierarchyBox[]
): Placement {
  const { run, root } = level;
  const txn = newRequestTransaction(run.g, run.ctx, {
    ignoreContainerEscape: true,
    affectEdgeRoutes: level.edgesPlaced,
  });
  const currTL = packBoundingBox(currPacking, run.guard).tl;
  const packedWithCurr: Node[] = [];
  for (const node of [...level.packedRootChildren, ...currPacking]) {
    run.guard.step();
    packedWithCurr.push(node);
  }
  const candidateFrame = frameForCandidates(
    level.frame,
    level.packedRootChildren,
    currPacking,
    root,
    run.guard
  );
  return {
    level,
    txn,
    currPacking,
    currTL,
    packedWithCurr,
    candidateFrame,
    hierarchyBoxes,
    packedDeltas: { x: Infinity, y: Infinity },
  };
}

/** Part of Go's loop body: the points beyond the packed bounds' top and left. */
function outsideCandidates(
  level: PackLevel,
  candidates: Candidates,
  currPacking: readonly Node[],
  packedTL: Point
): void {
  const { tl, br } = packFixedBoundingBox(currPacking, level.run.guard);
  const width = br.x - tl.x;
  const height = br.y - tl.y;
  const { top, left } = level.canMove;
  // Go notes that these candidates could also weigh which way the subgraph can move.
  const above = packedTL.y - height - SUBGRAPH_PADDING;
  const before = packedTL.x - width - SUBGRAPH_PADDING;
  if (top) candidates.list.push(newPoint(packedTL.x, above));
  if (left) candidates.list.push(newPoint(before, packedTL.y));
  if (top && left) candidates.list.push(newPoint(before, above));
}

/**
 * One turn of Go's greedy loop: places the next subgraph of `toPack` at its best candidate.
 * Returns `false` when no candidate is valid, which fails the level.
 */
export function placeNextSubgraph(level: PackLevel): boolean {
  const { guard } = level.run;
  guard.step();
  const hierarchyBoxes = binPackHierarchyBoxes(level.packed, guard);
  const { candidates, packedTL } = packedCandidates(level, hierarchyBoxes);
  const currPacking = level.toPack.shift() as Node[];
  outsideCandidates(level, candidates, currPacking, packedTL);
  const p = newPlacement(level, currPacking, hierarchyBoxes);
  for (const n of currPacking) {
    guard.step();
    addCandidate(candidates, originalTopLeft(level, n));
  }
  p.packedDeltas = binPackSmallestDeltas(level.packed, guard);
  const best = chooseCandidate(p, candidates.list);
  guard.step();
  if (best === undefined) {
    // The transaction is not used again.
    releaseTransaction(p.txn);
    return false;
  }
  commitChoice(p, best);
  level.occupied.add(best);
  for (const node of currPacking) {
    guard.step();
    level.packedRootChildren.push(node);
  }
  level.packed.push(currPacking);
  const deltas = binPackSmallestDeltas(level.toPack, guard);
  if (level.edgesPlaced) {
    const found = { edges: [] as Edge[], unique: new Set<Edge>() };
    collectEdgesInsideRoot(level, currPacking, found);
    addRoutedSegments(level, found.edges);
  } else {
    addEstimatedSegments(level, currPacking, deltas);
  }
  return true;
}
