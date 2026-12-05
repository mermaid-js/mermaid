// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/hierarchy/brandes_kopf.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/hierarchy/brandes_kopf.go (d2 411e9ce52): the
// three passes of one Brandes-Köpf sweep: `markConflicts`, `verticalAlignment`,
// `horizontalCompaction` (with the class shifts of the 2020 erratum by Brandes, Walter and
// Zink, Alg. 3b), `placeBlock` and `alignmentGap`.
// cspell:ignore Köpf Zink

import { Orientation } from '../geo/orientation.ts';
import { MAX_ENGINE_WORK_UNITS, WorkGuard } from '../limits/work.ts';
import type { RenderWorkBudget } from '../limits/work.ts';
import { SIBLING_DUMMY_SPACING, SIBLING_SPACING } from './placement-node.ts';
import type { PlacementNode } from './placement-node.ts';
import type { AlignmentNode } from './brandes-kopf-nodes.ts';

/** Pairs of placement nodes whose segment may not be aligned; symmetric. */
export type Conflicts = Map<PlacementNode, Set<PlacementNode>>;

function addConflict(conflicts: Conflicts, a: PlacementNode, b: PlacementNode): void {
  let set = conflicts.get(a);
  if (set === undefined) {
    set = new Set();
    conflicts.set(a, set);
  }
  set.add(b);
}

/** One sweep of `markConflicts`: forward tracks the rightmost inner upper end to the left. */
function markConflictsSweep(
  topLeft: readonly AlignmentNode[],
  forward: boolean,
  conflicts: Conflicts,
  guard: WorkGuard
): void {
  let level = -1;
  let bound = 0;
  for (let i = 0; i < topLeft.length; i++) {
    guard.step();
    const j = forward ? i : topLeft.length - 1 - i;
    const n = (topLeft[j] as AlignmentNode).pn;
    if (n.level !== level) {
      level = n.level;
      bound = forward ? -Infinity : Infinity;
    }
    bound = markNodeConflicts(n, forward, bound, conflicts, guard);
  }
}

/** One node of a sweep: its inner segment moves the bound, any other is checked against it. */
function markNodeConflicts(
  n: PlacementNode,
  forward: boolean,
  start: number,
  conflicts: Conflicts,
  guard: WorkGuard
): number {
  let bound = start;
  for (const above of n.aboves) {
    guard.step();
    if (n.isDummy && above.isDummy) {
      bound = forward ? Math.max(bound, above.rank) : Math.min(bound, above.rank);
    } else if (forward ? above.rank < bound : above.rank > bound) {
      addConflict(conflicts, n, above);
      addConflict(conflicts, above, n);
    }
  }
  return bound;
}

/**
 * Go's `markConflicts`: a segment that is not inner (between two dummies of one long edge)
 * conflicts when its upper end is on the wrong side of an inner segment.
 */
export function markConflicts(
  topLeft: readonly AlignmentNode[],
  renderBudget?: RenderWorkBudget
): Conflicts {
  const guard = new WorkGuard('MarkHierarchyConflicts', MAX_ENGINE_WORK_UNITS, renderBudget);
  const conflicts: Conflicts = new Map();
  for (const forward of [true, false]) markConflictsSweep(topLeft, forward, conflicts, guard);
  return conflicts;
}

/** Whether `n` may align with its median neighbour `m` in this sweep. */
function mayAlign(
  n: AlignmentNode,
  m: AlignmentNode,
  conflicts: Conflicts,
  horizontal: Orientation,
  lastAlignedRank: number
): boolean {
  if (conflicts.get(n.pn)?.has(m.pn) === true) return false;
  // Already aligned.
  if (n.alignedWith !== n) return false;
  // Either would align crossing edges.
  if (horizontal === Orientation.Left && lastAlignedRank >= m.pn.rank) return false;
  return !(horizontal === Orientation.Right && lastAlignedRank <= m.pn.rank);
}

/**
 * Go's `verticalAlignment`: each node joins the block of a median neighbour unless that would
 * cross a conflict or an earlier alignment of its level.
 */
export function verticalAlignment(
  nodes: readonly AlignmentNode[],
  conflicts: Conflicts,
  horizontal: Orientation,
  renderBudget?: RenderWorkBudget
): void {
  const guard = new WorkGuard('VerticalAlignment', MAX_ENGINE_WORK_UNITS, renderBudget);
  let lastAlignedRank = Infinity;
  for (const n of nodes) {
    guard.step();
    if (n.prevSibling === undefined) {
      lastAlignedRank = horizontal === Orientation.Left ? -Infinity : Infinity;
    }
    for (const m of n.medianNeighbors) {
      guard.step();
      if (!mayAlign(n, m, conflicts, horizontal, lastAlignedRank)) continue;
      m.alignedWith = n;
      n.root = m.root;
      n.alignedWith = n.root;
      m.root.blockSize = Math.max(m.root.blockSize, n.blockSize);
      m.root.leftPad = Math.max(m.root.leftPad, n.leftPad);
      m.root.rightPad = Math.max(m.root.rightPad, n.rightPad);
      lastAlignedRank = m.pn.rank;
    }
  }
}

/** The constraint a class boundary puts on the shift of the class before it. */
function propagateClassShift(sink: AlignmentNode, n: AlignmentNode, horizontal: Orientation) {
  const previous = n.prevSibling as AlignmentNode;
  const prev = previous.root;
  const current = n.root;
  const gap = alignmentGap(previous, n, horizontal);
  const offset = sink.shift + current.x - prev.x;
  if (horizontal === Orientation.Left) {
    prev.sink.shift = Math.min(prev.sink.shift, offset - prev.blockSize - gap);
  } else {
    prev.sink.shift = Math.max(prev.sink.shift, offset + current.blockSize + gap);
  }
}

/**
 * Go's `horizontalCompaction`: places each block against the blocks before it, then shifts each
 * class so that it clears its neighbouring classes, in sink order.
 */
export function horizontalCompaction(
  nodes: readonly AlignmentNode[],
  horizontalDirection: Orientation,
  renderBudget?: RenderWorkBudget
): void {
  const guard = new WorkGuard('HorizontalCompaction', MAX_ENGINE_WORK_UNITS, renderBudget);
  for (const n of nodes) {
    guard.step();
    if (n.root === n) placeBlock(n, horizontalDirection, guard);
  }
  const boundaries = classBoundaries(nodes, guard);
  for (const sink of nodes) {
    guard.step();
    if (sink.root.sink !== sink) continue;
    if (sink.shift === Infinity || sink.shift === -Infinity) sink.shift = 0;
    for (const n of boundaries.get(sink) ?? []) {
      guard.step();
      propagateClassShift(sink, n, horizontalDirection);
    }
  }
  for (const n of nodes) {
    guard.step();
    n.x += n.root.sink.shift;
  }
}

/**
 * Each node takes its block's x; the nodes whose sibling before them is in another class are
 * listed under their class's sink (Brandes et al. 2020, Alg. 3b).
 */
function classBoundaries(
  nodes: readonly AlignmentNode[],
  guard: WorkGuard
): Map<AlignmentNode, AlignmentNode[]> {
  const boundaries = new Map<AlignmentNode, AlignmentNode[]>();
  for (const n of nodes) {
    guard.step();
    n.x = n.root.x;
    if (n.prevSibling === undefined || n.root.sink === n.prevSibling.root.sink) continue;
    const list = boundaries.get(n.root.sink);
    if (list === undefined) boundaries.set(n.root.sink, [n]);
    else list.push(n);
  }
  return boundaries;
}

/** Go's `placeBlock`: the block of `root` as close to the blocks before it as the gaps allow. */
export function placeBlock(root: AlignmentNode, horizontal: Orientation, guard: WorkGuard): void {
  guard.step();
  if (root.x !== Infinity && root.x !== -Infinity) return;
  root.x = 0;
  let n = root;
  for (;;) {
    guard.step();
    if (n.prevSibling !== undefined) placeAfterSibling(root, n, n.prevSibling, horizontal, guard);
    n = n.alignedWith;
    if (n === root) break;
  }
}

/** Places the block before `n` and keeps `root`'s block clear of it, in one class. */
function placeAfterSibling(
  root: AlignmentNode,
  n: AlignmentNode,
  previous: AlignmentNode,
  horizontal: Orientation,
  guard: WorkGuard
): void {
  const prevRoot = previous.root;
  placeBlock(prevRoot, horizontal, guard);
  if (root.sink === root) root.sink = prevRoot.sink;
  if (root.sink !== prevRoot.sink) return;
  const delta = alignmentGap(previous, n, horizontal);
  root.x =
    horizontal === Orientation.Left
      ? Math.max(root.x, prevRoot.x + prevRoot.blockSize + delta)
      : Math.min(root.x, prevRoot.x - root.blockSize - delta);
}

/**
 * Go's `alignmentGap`: the sibling gap (smaller next to a dummy) plus the container paddings
 * of the two blocks on the sides that face each other.
 */
export function alignmentGap(
  previous: AlignmentNode,
  current: AlignmentNode,
  horizontal: Orientation
): number {
  let pad = SIBLING_SPACING;
  if (current.pn.isDummy || previous.pn.isDummy) pad = SIBLING_DUMMY_SPACING;
  if (horizontal === Orientation.Left) pad += previous.root.rightPad + current.root.leftPad;
  else pad += previous.root.leftPad + current.root.rightPad;
  return pad;
}
