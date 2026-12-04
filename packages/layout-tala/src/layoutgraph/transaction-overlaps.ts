// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/layoutgraph/transaction.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/layoutgraph/transaction.go (d2 411e9ce52):
// the overlap checks of a transaction. The existing-overlap sweep (`transactionSweepPadding`,
// `buildExistingOverlapSetInto`), the post-state candidates and their check
// (`collectOverlapValidationNodes`, `buildPostStateOverlapCandidates`, `isOverlapException`,
// `markDescendantOverlapExceptions`, `hasBadPostStateOverlap`) and the regression check
// (`checkExistingOverlapRegressions`, `markOverlapDirtyNodes`).
//
// Go reads each check's exception marks through slot numbers and caches them
// (`indexSlots`, `slotMarks`); the port keeps a set of the excepted nodes, which answers the
// same. The exception index itself (`indexOrder`) is kept as Go keeps it, stale entries
// included, because which node it names at a position decides what a commit accepts.

import { InvariantError } from '../invariant/errors.ts';
import type { WorkGuard } from '../limits/work.ts';
import { MAX_ENGINE_NODES, MAX_TRANSACTION_OVERLAP_REFERENCES } from '../limits/work.ts';
import { INVALID_CANDIDATE } from './errors.ts';
import type { CandidateRejection } from './errors.ts';
import { ExistingOverlapSet } from './existing-overlaps.ts';
import { NODE_GAP, TABLE_NODE_GAP } from './geometry-gaps.ts';
import type { Graph } from './graph.ts';
import { appendAncestorsGuarded } from './graph-walk.ts';
import { compareEntityIds } from './id.ts';
import { deltaToCounted, doesOverlap, doesOverlapExact } from './node-overlap.ts';
import { owningContainer } from './node.ts';
import type { Node } from './node.ts';
import { boxesMayInteract, MAX_SAFE_DELTA, overlapsWithGap } from './transaction-boxes.ts';
import type { SweepBox } from './transaction-boxes.ts';
import { walkDescendants } from './transaction-marks.ts';
import { geometryChangedAt, hasOriginalNodeOrder } from './transaction-state.ts';
import type { Transaction } from './transaction.ts';
import { BatchedSteps } from './work-batch.ts';

interface SweepNode {
  node: Node;
  index: number;
}

/** Go's `transactionFinite`. */
const finite = (value: number): boolean => Number.isFinite(value);

/** Go's `transactionNodeHasFiniteBox`: placed, with finite edges and no negative size. */
export function nodeHasFiniteBox(node: Node): boolean {
  const topLeft = node.topLeft;
  if (topLeft === undefined) return false;
  const { x, y } = topLeft;
  const { width, height } = node;
  return (
    finite(x) &&
    finite(y) &&
    finite(width) &&
    finite(height) &&
    finite(x + width) &&
    finite(y + height) &&
    width >= 0 &&
    height >= 0
  );
}

function boxOf(node: Node): SweepBox | undefined {
  const t = node.topLeft;
  if (t === undefined) return undefined;
  return { left: t.x, top: t.y, right: t.x + node.width, bottom: t.y + node.height };
}

/** Go's `transactionBoxesMayInteract`, on nodes. */
export function nodesMayInteract(first: Node, second: Node): boolean {
  if (first === second) return false;
  const a = boxOf(first);
  const b = boxOf(second);
  return a !== undefined && b !== undefined && boxesMayInteract(a, b);
}

function nodePadding(
  graph: Graph,
  node: Node,
  steps: BatchedSteps,
  edges: Set<unknown>
):
  | {
      margin: number;
      loop: number;
      edge: number;
    }
  | undefined {
  if (node.topLeft !== undefined && !nodeHasFiniteBox(node)) {
    // An empty container keeps NaN or infinite geometry until its final fit.
    if (node.isContainer && (graph.containers.get(node)?.length ?? 0) === 0) return undefined;
    const { x, y } = node.topLeft;
    steps.flushThrow(
      new InvariantError(
        `transaction node ${String(node.id)} has invalid geometry (x=${x} y=${y} width=${node.width} height=${node.height})`
      )
    );
  }
  const m = node.margin;
  if (!finite(m.top) || !finite(m.right) || !finite(m.bottom) || !finite(m.left)) {
    steps.flushThrow(
      new InvariantError(`transaction node ${String(node.id)} has non-finite margin`)
    );
  }
  let loop = 0;
  for (const offset of node.loopOffsets?.values() ?? []) {
    steps.step();
    if (!finite(offset)) {
      steps.flushThrow(
        new InvariantError(`transaction node ${String(node.id)} has a non-finite loop offset`)
      );
    }
    if (offset > loop) loop = offset;
  }
  let edge = 0;
  for (const e of node.edges) {
    steps.step();
    edges.add(e);
    edge = Math.max(edge, e.minWidth, e.minHeight);
  }
  return { margin: Math.max(m.top, m.right, m.bottom, m.left), loop, edge };
}

/**
 * Go's `transactionSweepPadding`: a padding no pair's exact spacing test can exceed, so the
 * sweep below never drops a pair the test would report.
 */
export function transactionSweepPadding(graph: Graph, guard: WorkGuard): number {
  const steps = new BatchedSteps(guard);
  const edges = new Set<unknown>();
  let maxMargin = 0;
  let maxLoopOffset = 0;
  let edgePadding = TABLE_NODE_GAP;
  for (const node of graph.nodes) {
    steps.step();
    const padding = nodePadding(graph, node, steps, edges);
    if (padding === undefined) continue;
    maxMargin = Math.max(maxMargin, padding.margin);
    if (padding.loop > maxLoopOffset) maxLoopOffset = padding.loop;
    edgePadding = Math.max(edgePadding, padding.edge);
  }
  for (const edge of graph.edges) {
    steps.step();
    edges.add(edge);
    edgePadding = Math.max(edgePadding, edge.minWidth, edge.minHeight);
  }
  steps.add(edges.size);
  steps.flush();
  const padding = Math.max(edgePadding, 2 * maxMargin, NODE_GAP + 2 * maxLoopOffset);
  if (!finite(padding)) throw new InvariantError('transaction overlap padding is non-finite');
  return padding;
}

/** Go's sweep order: by x, then id, then position in the node list. Stable. */
function sortSweep(nodes: SweepNode[]): void {
  nodes.sort((a, b) => {
    const ax = (a.node.topLeft as { x: number }).x;
    const bx = (b.node.topLeft as { x: number }).x;
    if (ax < bx) return -1;
    if (bx < ax) return 1;
    return compareEntityIds(a.node.id, b.node.id) || a.index - b.index;
  });
}

type AddPair = (exact: boolean, first: Node, second: Node) => void;

/** One step of the sweep: `c` against the active entries; returns those that stay active. */
function sweepStep(
  c: Node,
  active: readonly Node[],
  padding: number,
  addPair: AddPair,
  guard: WorkGuard
): Node[] {
  const ct = c.topLeft as { x: number; y: number };
  const kept: Node[] = [];
  for (const other of active) {
    guard.step();
    if (other === c) continue;
    const ot = other.topLeft as { x: number; y: number };
    if (ot.x + other.width + padding <= ct.x) continue;
    kept.push(other);
    if (ot.y >= ct.y + c.height + padding || ct.y >= ot.y + other.height + padding) continue;
    if (doesOverlapExact(c, other)) addPair(true, c, other);
    if (doesOverlap(c, other) || doesOverlap(other, c)) addPair(false, c, other);
  }
  kept.push(c);
  return kept;
}

/** The sweep of `buildExistingOverlapSet`: one unit per entry and per active entry met. */
function sweepExistingOverlaps(
  placed: readonly SweepNode[],
  padding: number,
  addPair: AddPair,
  guard: WorkGuard
): void {
  let active: Node[] = [];
  for (const current of placed) {
    guard.step();
    active = sweepStep(current.node, active, padding, addPair, guard);
  }
}

/**
 * Go's `buildExistingOverlapSetInto`: the pairs of placed nodes that overlap now, exactly and
 * with their spacing, found by a sweep in x with the sweep padding. `referenceLimit` bounds
 * the directed references kept.
 */
export function buildExistingOverlapSet(
  graph: Graph,
  guard: WorkGuard,
  referenceLimit: number = MAX_TRANSACTION_OVERLAP_REFERENCES
): ExistingOverlapSet {
  const set = new ExistingOverlapSet();
  const padding = transactionSweepPadding(graph, guard);
  const placed: SweepNode[] = [];
  graph.nodes.forEach((node, index) => {
    guard.step();
    if (nodeHasFiniteBox(node)) placed.push({ node, index });
  });
  guard.step();
  // The sweep meets each pair once; a pair repeats only when the node list repeats a node.
  const dedupe = new Set(placed.map((entry) => entry.node)).size !== placed.length;
  sortSweep(placed);
  let references = 0;
  sweepExistingOverlaps(
    placed,
    padding,
    (exact, first, second) => {
      if (referenceLimit < 2 || references > referenceLimit - 2) {
        throw new Error(`TALA transaction overlap references exceed limit ${referenceLimit}`);
      }
      set.addPair(exact, first, second, dedupe);
      references += 2;
    },
    guard
  );
  return set;
}

/**
 * Go's `collectOverlapValidationNodes`: with the node list in its captured order, marks the
 * nodes whose geometry changed (one unit per node) and says the check may look at those only.
 */
export function collectOverlapValidationNodes(t: Transaction): boolean {
  const state = t.priorGraphState;
  const nodes = t.graph.nodes;
  t.scratch.dirtyNodeMarks = [];
  if (!hasOriginalNodeOrder(state, t.graph)) return false;
  t.scratch.dirtyNodeMarks = nodes.map((node, index) => geometryChangedAt(state, index, node));
  t.guard.add(nodes.length);
  return true;
}

/** Go's `collectFixedOrigins`: the first pinned origin of each container. */
export function collectFixedOrigins(t: Transaction): void {
  const origins = new Map<Node | undefined, { x: number; y: number }>();
  t.scratch.fixedOrigins = origins;
  if (!t.priorGraphState.hasFixedTopLeft) return;
  const steps = new BatchedSteps(t.guard);
  for (const node of t.graph.nodes) {
    steps.step();
    const topLeft = node.topLeft;
    const fixed = node.fixedTopLeft;
    if (topLeft === undefined || fixed === undefined) continue;
    const key = owningContainer(node);
    if (origins.has(key)) continue;
    origins.set(key, { x: topLeft.x - fixed.x, y: topLeft.y - fixed.y });
  }
  steps.flush();
}

function addCandidatePair(
  t: Transaction,
  first: number,
  second: number,
  references: { count: number }
): void {
  if (references.count > MAX_TRANSACTION_OVERLAP_REFERENCES - 2) {
    throw new Error(
      `TALA transaction overlap references exceed limit ${MAX_TRANSACTION_OVERLAP_REFERENCES}`
    );
  }
  const candidates = t.scratch.overlapCandidates;
  for (const [a, b] of [
    [first, second],
    [second, first],
  ] as const) {
    let list = candidates[a];
    if (list === undefined) {
      list = [];
      candidates[a] = list;
      t.scratch.candidateLists.push(a);
    }
    list.push(b);
  }
  references.count += 2;
}

/** `addCandidatePair`, with the pending units charged before its limit error (Go's `flushWith`). */
function addPairFlushing(
  t: Transaction,
  first: number,
  second: number,
  references: { count: number },
  steps: BatchedSteps
): void {
  try {
    addCandidatePair(t, first, second, references);
  } catch (error) {
    steps.flushThrow(error);
  }
}

/** The sparse broad phase: each changed node against every node. */
function dirtyScan(t: Transaction, steps: BatchedSteps, references: { count: number }): void {
  const nodes = t.graph.nodes;
  const { dirtyNodeMarks: marks, overlapBoxes: boxes } = t.scratch;
  nodes.forEach((firstNode, first) => {
    const firstBox = boxes[first];
    if (marks[first] !== true || firstBox === undefined) return;
    nodes.forEach((secondNode, second) => {
      const secondBox = boxes[second];
      if (second === first || firstNode === secondNode || secondBox === undefined) return;
      if (marks[second] === true && second < first) return;
      if (!boxesMayInteract(firstBox, secondBox)) return;
      try {
        addCandidatePair(t, first, second, references);
      } catch (error) {
        steps.add(second + 1);
        steps.flushThrow(error);
      }
    });
    steps.add(nodes.length);
  });
}

/** The full broad phase: a sweep in x over the finite boxes, all pairs for the others. */
function sweepScan(
  t: Transaction,
  dirtyOnly: boolean,
  steps: BatchedSteps,
  references: { count: number }
): void {
  const nodes = t.graph.nodes;
  const { dirtyNodeMarks: marks, overlapInvalidBoxes: invalid } = t.scratch;
  const sweep: SweepNode[] = [];
  nodes.forEach((node, index) => {
    if (node.topLeft !== undefined && invalid[index] !== true) sweep.push({ node, index });
  });
  sortSweep(sweep);
  let active: SweepNode[] = [];
  for (const current of sweep) {
    steps.step();
    const kept: SweepNode[] = [];
    const cx = (current.node.topLeft as { x: number }).x;
    for (const other of active) {
      steps.step();
      // Equality stays active: Go's broad phase rejects only a gap of more than 500.
      if ((other.node.topLeft as { x: number }).x + other.node.width + MAX_SAFE_DELTA < cx)
        continue;
      kept.push(other);
      if (other.node === current.node || !nodesMayInteract(other.node, current.node)) continue;
      if (dirtyOnly && marks[other.index] !== true && marks[current.index] !== true) continue;
      addPairFlushing(t, other.index, current.index, references, steps);
    }
    kept.push(current);
    active = kept;
  }
  if (invalid.includes(true)) invalidBoxScan(t, dirtyOnly, steps, references);
}

function hasInvalidBox(invalid: readonly boolean[], first: number, second: number): boolean {
  return invalid[first] === true || invalid[second] === true;
}

function pairRelevantForDirtyScan(
  marks: readonly boolean[],
  dirtyOnly: boolean,
  first: number,
  second: number
): boolean {
  return !dirtyOnly || marks[first] === true || marks[second] === true;
}

function scanInvalidPair(
  t: Transaction,
  dirtyOnly: boolean,
  first: number,
  second: number,
  steps: BatchedSteps,
  references: { count: number }
): void {
  const { dirtyNodeMarks: marks, overlapInvalidBoxes: invalid } = t.scratch;
  if (!hasInvalidBox(invalid, first, second)) return;
  if (!pairRelevantForDirtyScan(marks, dirtyOnly, first, second)) return;
  steps.step();
  const nodes = t.graph.nodes;
  if (nodesMayInteract(nodes[first] as Node, nodes[second] as Node)) {
    addPairFlushing(t, first, second, references, steps);
  }
}

function scanInvalidFromFirst(
  t: Transaction,
  dirtyOnly: boolean,
  first: number,
  steps: BatchedSteps,
  references: { count: number }
): void {
  const count = t.graph.nodes.length;
  for (let second = first + 1; second < count; second++) {
    scanInvalidPair(t, dirtyOnly, first, second, steps, references);
  }
}

/** A non-finite or negative box follows Go's plain comparisons, which a sweep cannot order. */
function invalidBoxScan(
  t: Transaction,
  dirtyOnly: boolean,
  steps: BatchedSteps,
  references: { count: number }
): void {
  const count = t.graph.nodes.length;
  for (let first = 0; first < count; first++) {
    scanInvalidFromFirst(t, dirtyOnly, first, steps, references);
  }
}

/**
 * Go's `buildPostStateOverlapCandidates`: the pairs the post-state overlap check tests, in
 * candidate lists sorted by node-list position. A sparse trial (`dirtyOnly`, a quarter of the
 * nodes changed at most) scans changed nodes against all; otherwise a sweep. With `dirtyOnly`
 * only pairs with a changed node are kept, and the exception index is reused from the last
 * build when it is ready, even if the node list moved since.
 */
export function buildPostStateOverlapCandidates(t: Transaction, dirtyOnly: boolean): void {
  const steps = new BatchedSteps(t.guard);
  const nodes = t.graph.nodes;
  if (nodes.length > MAX_ENGINE_NODES) {
    throw new Error(`TALA transaction node count exceeds limit ${MAX_ENGINE_NODES}`);
  }
  const scratch = t.scratch;
  scratch.overlapCandidates = [];
  scratch.candidateLists = [];
  scratch.overlapInvalidBoxes = nodes.map(
    (node) => node.topLeft !== undefined && !nodeHasFiniteBox(node)
  );
  scratch.overlapBoxes = nodes.map(boxOf);
  if (!dirtyOnly || !t.indexOrderReady) t.indexOrder = [...nodes];
  let dirtyCount = 0;
  if (dirtyOnly) for (const mark of scratch.dirtyNodeMarks) if (mark) dirtyCount++;
  steps.add(nodes.length);
  t.indexOrderReady = dirtyOnly;
  const references = { count: 0 };
  if (dirtyOnly && dirtyCount * 4 < nodes.length) dirtyScan(t, steps, references);
  else sweepScan(t, dirtyOnly, steps, references);
  scratch.candidateLists.sort((a, b) => a - b);
  for (const index of scratch.candidateLists)
    scratch.overlapCandidates[index]?.sort((a, b) => a - b);
  steps.add(nodes.length);
  steps.flush();
}

/**
 * Go's `isOverlapException`: the candidate at node-list position `index` is excepted when the
 * exception index names, at that position, a node of `excepted` other than `node` itself.
 */
function isOverlapException(
  t: Transaction,
  index: number,
  node: Node,
  excepted: ReadonlySet<Node>
): boolean {
  if (index >= t.indexOrder.length) return false;
  const named = t.indexOrder[index] as Node;
  return named !== node && excepted.has(named);
}

/** The exceptions of `node`'s post-state check: itself, its descendants and its ancestors. */
function postStateExceptions(t: Transaction, node: Node, steps: BatchedSteps): Set<Node> {
  const excepted = new Set<Node>();
  if (node.isContainer || node.isClusterVessel || t.graph.sequences.has(node)) {
    steps.flush();
    // Go's markDescendantOverlapExceptions: the walk's units and one per descendant.
    const walk = walkDescendants(t, node, excepted);
    const units = walk.units + walk.descendants.length;
    if (units !== 0) t.guard.add(units);
  }
  if (node.container !== undefined || node.cluster !== undefined || node.sequence !== undefined) {
    steps.flush();
    for (const ancestor of appendAncestorsGuarded([], node, t.guard)) {
      steps.step();
      excepted.add(ancestor);
    }
  }
  return excepted;
}

/**
 * Go's `hasBadPostStateOverlap`: the node at `nodeIndex` overlaps one of its candidates that
 * is not excepted. Units go to `steps`, which is flushed before every direct charge and
 * before returning.
 */
export function hasBadPostStateOverlap(
  t: Transaction,
  nodeIndex: number,
  steps: BatchedSteps
): boolean {
  const node = t.graph.nodes[nodeIndex] as Node;
  const nodeBox = t.scratch.overlapBoxes[nodeIndex];
  if (nodeBox === undefined || node.cluster !== undefined) return steps.flushThen(false);
  const excepted = postStateExceptions(t, node, steps);
  const isNear = t.priorGraphState.existingOverlaps?.nearExceptionsOf(node);
  const topLeft = node.topLeft as { x: number; y: number };
  const candidates = t.scratch.overlapCandidates[nodeIndex] ?? [];
  for (const [position, otherIndex] of candidates.entries()) {
    const other = t.graph.nodes[otherIndex] as Node;
    if (isOverlapException(t, otherIndex, node, excepted) || isNear?.(other) === true) continue;
    const otherBox = t.scratch.overlapBoxes[otherIndex];
    if (otherBox === undefined || other === node || !boxesMayInteract(nodeBox, otherBox)) continue;
    const { delta, units } = deltaToCounted(node, other, topLeft);
    steps.add(units);
    if (overlapsWithGap(nodeBox, otherBox, delta)) {
      steps.add(position + 1);
      return steps.flushThen(true);
    }
  }
  steps.add(candidates.length);
  return steps.flushThen(false);
}

/**
 * Go's `markOverlapDirtyNodes`: the set numbers of the changed nodes of the node list.
 */
function overlapDirtyNodes(t: Transaction, set: ExistingOverlapSet): Set<number> {
  const dirty = new Set<number>();
  t.graph.nodes.forEach((node, index) => {
    if (t.scratch.dirtyNodeMarks[index] !== true) return;
    const i = set.indexOf(node);
    if (i >= 0) dirty.add(i);
  });
  return dirty;
}

/**
 * Go's `checkExistingOverlapRegressions` (its stepped form, which Go runs when a regression is
 * found and which charges the same units otherwise): a pair that overlapped with its spacing
 * but not exactly at the transaction's start must not overlap exactly now. One unit per node
 * with a near pair and per ordered pair inspected (with `useDirtyValidation`, the pairs with a
 * changed end).
 */
export function checkExistingOverlapRegressions(
  t: Transaction,
  steps: BatchedSteps,
  useDirtyValidation: boolean
): CandidateRejection | undefined {
  const set = t.priorGraphState.existingOverlaps;
  if (set === undefined || set.nearKeys === 0) return undefined;
  const dirty = useDirtyValidation ? overlapDirtyNodes(t, set) : undefined;
  for (const [i, neighbors] of set.near.entries()) {
    if (neighbors.length === 0) continue;
    steps.step();
    if (regressedPair(set, i, neighbors, dirty, steps)) return steps.flushThen(INVALID_CANDIDATE);
  }
  return undefined;
}

/** The near pairs of node `i` (with a changed end, under `dirty`): one became exact. */
function regressedPair(
  set: ExistingOverlapSet,
  i: number,
  neighbors: readonly number[],
  dirty: ReadonlySet<number> | undefined,
  steps: BatchedSteps
): boolean {
  const exact = set.mark(true, i);
  const first = set.nodes[i] as Node;
  const firstChanged = dirty?.has(i) === true;
  for (const j of neighbors) {
    if (dirty !== undefined && !firstChanged && !dirty.has(j)) continue;
    steps.step();
    if (!set.marked(j, exact) && doesOverlapExact(first, set.nodes[j] as Node)) return true;
  }
  return false;
}
