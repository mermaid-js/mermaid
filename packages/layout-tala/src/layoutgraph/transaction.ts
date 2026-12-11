// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/layoutgraph/transaction.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/layoutgraph/transaction.go (d2 411e9ce52):
// the transaction (`Transaction`, `TransactionOptions`, `newTransactionWithOptionsContext`,
// `AddOp`, `Clear`, `Commit`, `Rollback`, `UpdateState`, `CloneGeometryContext`,
// `PreservePriorGraphState`, `CapturePlacementCosts`, `RestorePlacementCosts`, `Release`,
// `repositionContainers`, `containerCheckOrder`, `compareNodeKeys`); `NewRequestTransaction`
// of tree_access.go, `NewRequestTransactionWithWorkGuard` and `RestoreGraphState` of
// structure_api.go and `OriginalDimensions` of placement_access.go.
//
// A transaction runs speculative operations on a graph, checks the result and rolls back a
// rejected one. Go's per-graph free lists (`commitScratchFree`, `spareGraphStates`,
// `spareOverlapSets`, `spareContainerMemos`) are gone: a transaction owns its scratch, and
// nothing outlives the run. Go's container memo (container_memo.go) answers the commit's
// container checks from earlier passes with the units and verdicts of the stepped loop; the
// port runs the stepped loop (D777).

import type { Point } from '../geo/point.ts';
import type { WorkGuard } from '../limits/work.ts';
import { syncClusters } from './cluster-geometry.ts';
import { INVALID_CANDIDATE } from './errors.ts';
import type { CandidateRejection } from './errors.ts';
import type { Graph } from './graph.ts';
import { FixedOriginCache, structurallyBad } from './graph-validation.ts';
import { compareEntityIds } from './id.ts';
import { wrapChildren } from './node-fit.ts';
import { area as nodeArea, compareNodeIdentity } from './node-geometry.ts';
import { owningContainer } from './node.ts';
import type { Node } from './node.ts';
import {
  edgeLengthCacheEntries,
  restorePlacementCosts,
  snapshotPlacementCosts,
} from './graph-costs.ts';
import type { PlacementCostSnapshot } from './graph-costs.ts';
import type { RunContext } from './run-context.ts';
import { syncSequences } from './sequence-geometry.ts';
import { restoreGeometry } from './snapshot-slots.ts';
import { containerBad } from './transaction-marks.ts';
import {
  buildExistingOverlapSet,
  buildPostStateOverlapCandidates,
  checkExistingOverlapRegressions,
  collectFixedOrigins,
  collectOverlapValidationNodes,
  hasBadPostStateOverlap,
} from './transaction-overlaps.ts';
import type { SweepBox } from './transaction-boxes.ts';
import { restoreEdge, restoreTopology } from './transaction-snapshot.ts';
import { newGraphStateSnapshot, updateGraphState } from './transaction-state.ts';
import type { GraphState } from './transaction-state.ts';
import { BatchedSteps } from './work-batch.ts';

/** Go's `maxEngineTopologyReferences` (topology_preflight.go). */
const MAX_ENGINE_TOPOLOGY_REFERENCES = 1_000_000;

/** Go's `TransactionOptions`. */
export interface TransactionOptions {
  /** Re-wrap and check every container after each operation. */
  affectContainers?: boolean;
  /** Skip the containment checks. */
  ignoreContainerEscape?: boolean;
  /** Record the routes, for operations that move routed edges with their nodes. */
  affectEdgeRoutes?: boolean;
  /**
   * The caller's promise that the operations change only node geometry and cluster
   * arrangement. Go uses it for its container memo, which the port does not have (D777).
   */
  stableStructure?: boolean;
}

/**
 * An operation of a transaction: Go's `func() error`. It returns a candidate rejection where
 * Go returns `ErrInvalidCandidate` or `ErrNonImprovingCandidate`, and throws every other error.
 * An operation that never rejects may return nothing.
 */
export type TransactionOp = (() => CandidateRejection | undefined) | (() => void);

/** Go's `commitScratch`: what one commit's checks leave for the next check of that commit. */
export interface CommitScratch {
  dirtyNodeMarks: boolean[];
  fixedOrigins: Map<Node | undefined, Point>;
  overlapCandidates: (number[] | undefined)[];
  candidateLists: number[];
  overlapBoxes: (SweepBox | undefined)[];
  overlapInvalidBoxes: boolean[];
}

/** Go's `Transaction`. */
export interface Transaction {
  ops: TransactionOp[];
  graph: Graph;
  options: Required<TransactionOptions>;
  guard: WorkGuard;
  priorGraphState: GraphState;
  spareGraphState: GraphState | undefined;
  /** Stage-owned rollback data for the placement costs; `rollbackTransaction` ignores it. */
  placementCostSnapshot: PlacementCostSnapshot | undefined;
  /**
   * The node list as it was when the exception index was last built. A sparse commit reuses
   * it, so after a reorder it can name another node at a position than the list does.
   */
  indexOrder: Node[];
  indexOrderReady: boolean;
  /** The rollback point is shared (a geometry clone, `preservePriorGraphState`). */
  priorGraphStateShared: boolean;
  /** A clone: the existing-overlap set belongs to the transaction it was cloned from. */
  sharedOverlaps: boolean;
  /** The commits of this transaction now running (an operation may commit it again). */
  runningOps: number;
  scratch: CommitScratch;
}

function newScratch(): CommitScratch {
  return {
    dirtyNodeMarks: [],
    fixedOrigins: new Map(),
    overlapCandidates: [],
    candidateLists: [],
    overlapBoxes: [],
    overlapInvalidBoxes: [],
  };
}

function resolveOptions(options: TransactionOptions): Required<TransactionOptions> {
  return {
    affectContainers: options.affectContainers === true,
    ignoreContainerEscape: options.ignoreContainerEscape === true,
    affectEdgeRoutes: options.affectEdgeRoutes === true,
    stableStructure: options.stableStructure === true,
  };
}

/**
 * Go's `(*Graph).newTransactionWithOptionsContext`: a transaction on `graph` whose rollback
 * point is the graph now, charging `guard` (the run's transaction guard when unset).
 */
export function newTransaction(
  ctx: RunContext,
  graph: Graph,
  options: TransactionOptions = {},
  guard: WorkGuard = ctx.transactionWork
): Transaction {
  const resolved = resolveOptions(options);
  const state = newGraphStateSnapshot({ captureEdgeRoutes: resolved.affectEdgeRoutes });
  updateGraphState(state, graph, guard);
  state.existingOverlaps = buildExistingOverlapSet(graph, guard);
  return {
    ops: [],
    graph,
    options: resolved,
    guard,
    priorGraphState: state,
    spareGraphState: undefined,
    placementCostSnapshot: undefined,
    indexOrder: [],
    indexOrderReady: false,
    priorGraphStateShared: false,
    sharedOverlaps: false,
    runningOps: 0,
    scratch: newScratch(),
  };
}

/** Go's `(*Graph).NewRequestTransaction`: a transaction charging the run's guard. */
export function newRequestTransaction(
  graph: Graph,
  ctx: RunContext,
  options: TransactionOptions = {}
): Transaction {
  return newTransaction(ctx, graph, options, ctx.transactionWork);
}

/** Go's `(*Graph).NewRequestTransactionWithWorkGuard`: a transaction charging `guard`. */
export function newRequestTransactionWithWorkGuard(
  graph: Graph,
  ctx: RunContext,
  guard: WorkGuard,
  options: TransactionOptions = {}
): Transaction {
  return newTransaction(ctx, graph, options, guard);
}

/** Go's `(*Transaction).AddOp`. */
export function addOp(t: Transaction, op: TransactionOp): void {
  t.ops.push(op);
}

/**
 * Go's `(*Transaction).Clear`: empties the operation list. While a commit of this transaction
 * runs its operations, a new list is started, so the running commit runs every operation it
 * started with and none added after.
 */
export function clearTransaction(t: Transaction): void {
  if (t.runningOps > 0) t.ops = [];
  else t.ops.length = 0;
}

/**
 * Go's `RestoreGraphState` and the body of `(*Transaction).Rollback`: puts `graph` back as
 * `state` captured it.
 */
export function restoreGraphState(graph: Graph, state: GraphState): void {
  if (state.captureTopology) {
    if (state.topology !== undefined) restoreTopology(graph, state.topology);
    return;
  }
  // Each restore writes its own node only (nodes sharing a point recorded one value for it).
  for (const entry of state.slots.entries) restoreGeometry(entry.node, entry.geometry);
  for (const s of state.clusterStates) {
    s.cluster.arrangement = s.arrangement;
    s.cluster.desiredArrangement = s.desired;
    s.cluster.padding = s.padding;
  }
  for (const [edge, snapshot] of state.edgeGeometry ?? []) restoreEdge(edge, snapshot);
  for (const s of state.treeOrientations) s.tree.orientation = s.orientation;
  const nodes = state.originalNodesRef;
  nodes.length = state.originalNodes.length;
  state.originalNodes.forEach((node, i) => {
    nodes[i] = node;
  });
  graph.nodes = nodes;
}

/** Go's `(*Transaction).Rollback`: the graph as the rollback point has it. Idempotent. */
export function rollbackTransaction(t: Transaction): void {
  restoreGraphState(t.graph, t.priorGraphState);
}

/**
 * Go's `(*Transaction).UpdateState`: the graph now becomes the rollback point. The existing
 * overlaps stay those of the transaction's start. A failed capture rolls back and throws.
 */
export function updateTransactionState(t: Transaction): void {
  const previous = t.priorGraphState;
  const updated = t.spareGraphState ?? newGraphStateSnapshot();
  updated.captureTopology = previous.captureTopology;
  updated.captureEdgeRoutes = previous.captureEdgeRoutes;
  try {
    updateGraphState(updated, t.graph, t.guard);
  } catch (error) {
    rollbackTransaction(t);
    throw error;
  }
  updated.existingOverlaps = previous.existingOverlaps;
  t.priorGraphState = updated;
  if (t.priorGraphStateShared) {
    t.spareGraphState = undefined;
    t.priorGraphStateShared = false;
  } else {
    t.spareGraphState = previous;
  }
}

/**
 * Go's `(*Transaction).PreservePriorGraphState`: pins the rollback point, so a later
 * `updateTransactionState` does not reuse it, and returns it.
 */
export function preservePriorGraphState(t: Transaction): GraphState {
  t.priorGraphStateShared = true;
  return t.priorGraphState;
}

/**
 * Go's `(*Transaction).CloneGeometryContext`: a nested transaction that may only move
 * geometry, sharing this one's rollback point and guard.
 */
export function cloneGeometryTransaction(t: Transaction): Transaction {
  if (t.priorGraphState.captureTopology) {
    throw new Error('TALA topology transaction requires an independent clone');
  }
  t.priorGraphStateShared = true;
  return {
    ...t,
    ops: [...t.ops],
    spareGraphState: undefined,
    placementCostSnapshot: undefined,
    indexOrder: [],
    indexOrderReady: false,
    priorGraphStateShared: true,
    sharedOverlaps: true,
    runningOps: 0,
    scratch: newScratch(),
  };
}

/**
 * Go's `(*Transaction).Release`: the caller is done with the transaction. Go hands its storage
 * to the graph for reuse; the port keeps none, so only the operations are dropped.
 */
export function releaseTransaction(t: Transaction): void {
  if (t.priorGraphStateShared) return;
  t.spareGraphState = undefined;
  t.ops = [];
}

/**
 * Go's `(*Transaction).CapturePlacementCosts`: attaches a rollback point for the graph's
 * placement costs, once; one unit per edge-length cache entry.
 */
export function captureTransactionPlacementCosts(t: Transaction, location: string): void {
  if (t.placementCostSnapshot !== undefined) return;
  const entries = edgeLengthCacheEntries(t.graph);
  if (entries > MAX_ENGINE_TOPOLOGY_REFERENCES) {
    throw new Error(
      `TALA ${location} edge-length cache entries exceed limit ${MAX_ENGINE_TOPOLOGY_REFERENCES}`
    );
  }
  t.guard.add(entries);
  t.placementCostSnapshot = snapshotPlacementCosts(t.graph);
}

/** Go's `(*Transaction).RestorePlacementCosts`: restores and drops the captured costs. */
export function restoreTransactionPlacementCosts(t: Transaction): boolean {
  const costs = t.placementCostSnapshot;
  if (costs === undefined) return false;
  t.placementCostSnapshot = undefined;
  restorePlacementCosts(costs);
  return true;
}

/** Go's `(*Transaction).OriginalDimensions`: the node's size at the rollback point. */
export function originalDimensions(t: Transaction, node: Node): { width: number; height: number } {
  const geometry = t.priorGraphState.slots.lookup(node);
  return { width: geometry?.width ?? 0, height: geometry?.height ?? 0 };
}

/** Go's `cmp.Compare` on floats: NaN sorts first. */
export function compareFloats(a: number, b: number): number {
  if (a < b || (Number.isNaN(a) && !Number.isNaN(b))) return -1;
  if (a > b || (!Number.isNaN(a) && Number.isNaN(b))) return 1;
  return 0;
}

function comparePlacedPositions(a: Point, b: Point): number {
  return compareFloats(a.x, b.x) || compareFloats(a.y, b.y);
}

function compareNodePosition(a: Node, b: Node): number {
  if (a.topLeft === undefined) return b.topLeft === undefined ? 0 : -1;
  if (b.topLeft === undefined) return 1;
  return comparePlacedPositions(a.topLeft, b.topLeft);
}

function compareNodeGeometry(a: Node, b: Node): number {
  return (
    compareNodePosition(a, b) ||
    compareFloats(a.width, b.width) ||
    compareFloats(a.height, b.height)
  );
}

/** Go's `compareNodeKeys`: the root first, then by id, then by geometry. */
export function compareNodeKeys(a: Node | undefined, b: Node | undefined): number {
  if (a === b) return 0;
  return compareNodeIdentity(a, b) || compareNodeGeometry(a as Node, b as Node);
}

/**
 * Go's `containerCheckOrder`: the container keys as the stepped container check visits them,
 * the root first, then by id, then by geometry. (`Array.prototype.sort` would put the root,
 * `undefined`, last without asking the comparator.)
 */
export function containerCheckOrder(graph: Graph): (Node | undefined)[] {
  const keys: Node[] = [];
  let hasRoot = false;
  for (const key of graph.containers.keys()) {
    if (key === undefined) hasRoot = true;
    else keys.push(key);
  }
  keys.sort(compareNodeKeys);
  return hasRoot ? [undefined, ...keys] : keys;
}

/**
 * Go's `repositionContainers`: re-wraps every placed container, smallest area first; one unit
 * per container key and per wrap.
 */
function repositionContainers(t: Transaction): void {
  const steps = new BatchedSteps(t.guard);
  const containers: Node[] = [];
  for (const container of t.graph.containers.keys()) {
    steps.step();
    if (container?.topLeft !== undefined) containers.push(container);
  }
  steps.flush();
  // Go's comparator says "less" or "greater", never "equal".
  containers.sort((a, b) => {
    const less =
      nodeArea(a) === nodeArea(b) ? compareEntityIds(a.id, b.id) < 0 : nodeArea(a) < nodeArea(b);
    return less ? -1 : 1;
  });
  for (const container of containers) {
    wrapChildren(container);
    t.guard.step();
  }
}

/** One operation's container pass: re-wrap, then check every container in a fixed order. */
function checkContainers(t: Transaction): CandidateRejection | undefined {
  repositionContainers(t);
  const origins = new FixedOriginCache();
  for (const container of containerCheckOrder(t.graph)) {
    t.guard.step();
    if (container?.topLeft === undefined) continue;
    if (containerBad(t, container, origins)) return INVALID_CANDIDATE;
  }
  return undefined;
}

/** Runs the operations Commit started with, each followed by its syncs. */
function runOps(t: Transaction): CandidateRejection | undefined {
  // Go ranges over the list as it was: an operation that clears or adds does not change it.
  const ops = t.ops;
  const count = ops.length;
  for (let i = 0; i < count; i++) {
    t.guard.step();
    const rejection = (ops[i] as TransactionOp)();
    if (rejection !== undefined) return rejection;
    if (t.options.affectContainers) {
      const bad = checkContainers(t);
      if (bad !== undefined) return bad;
    }
    syncClusters(t.graph);
    syncSequences(t.graph);
  }
  return undefined;
}

/** One node's structural check, with its container's fixed origin from this commit. */
function nodeStructurallyBad(t: Transaction, node: Node, steps: BatchedSteps): boolean {
  const origins = t.scratch.fixedOrigins;
  const cached = origins.size === 0 ? undefined : origins.get(owningContainer(node));
  return structurallyBad(
    t.graph,
    node,
    t.priorGraphState,
    t.options.ignoreContainerEscape,
    { cached: cached === undefined ? undefined : { x: cached.x, y: cached.y } },
    steps
  ).bad;
}

/** The structural check of every node after the operations. */
function structuralChecks(t: Transaction, steps: BatchedSteps): CandidateRejection | undefined {
  const { options, scratch } = t;
  const onlyFixedTopLeft = options.ignoreContainerEscape && scratch.fixedOrigins.size === 0;
  let loopUnits = 0;
  for (const node of t.graph.nodes) {
    loopUnits++;
    if (node.topLeft === undefined) continue;
    if (onlyFixedTopLeft && (node.cluster !== undefined || node.fixedTopLeft === undefined)) {
      loopUnits++;
      continue;
    }
    let bad: boolean;
    try {
      bad = nodeStructurallyBad(t, node, steps);
    } catch (error) {
      steps.add(loopUnits);
      return steps.flushThrow(error);
    }
    if (bad) {
      steps.add(loopUnits);
      return steps.flushThen(INVALID_CANDIDATE);
    }
  }
  steps.add(loopUnits);
  steps.flush();
  return undefined;
}

/** The checks of the graph after the operations. */
function validate(t: Transaction): CandidateRejection | undefined {
  const useDirtyValidation = collectOverlapValidationNodes(t);
  collectFixedOrigins(t);
  const steps = new BatchedSteps(t.guard);
  const structural = structuralChecks(t, steps);
  if (structural !== undefined) return structural;
  buildPostStateOverlapCandidates(t, useDirtyValidation);
  for (const index of t.scratch.candidateLists) {
    steps.step();
    if ((t.graph.nodes[index] as Node).topLeft === undefined) continue;
    if (hasBadPostStateOverlap(t, index, steps)) return INVALID_CANDIDATE;
  }
  steps.flush();
  const regression = checkExistingOverlapRegressions(t, steps, useDirtyValidation);
  steps.flush();
  return regression;
}

/**
 * Go's `(*Transaction).Commit`: runs the operations, then checks the graph. A rejection
 * (returned) or an error (thrown) rolls the graph back first, so a caller never sees a
 * half-applied candidate. An accepted commit leaves the rollback point where it was.
 */
export function commitTransaction(t: Transaction): CandidateRejection | undefined {
  t.runningOps++;
  let rejection: CandidateRejection | undefined;
  try {
    rejection = runOps(t) ?? validate(t);
  } catch (error) {
    t.runningOps--;
    rollbackTransaction(t);
    throw error;
  }
  t.runningOps--;
  if (rejection !== undefined) rollbackTransaction(t);
  return rejection;
}
