// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/placement/cluster_optimization.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/placement/cluster_optimization.go (d2
// 411e9ce52): the rollback of the cluster optimizations, `alignConnectedNodes`, `alignVessel`,
// `optimizeCluster` and `optimizeClusterWithRollback` (#1471); `OptimizeClusters` and
// `optimizeClustersAtomic` (#1472).
// cspell:ignore gapreduction

import { Orientation } from '../geo/orientation.ts';
import { PRECISION, precisionCompare } from '../geo/precision.ts';
import { round } from '../go-math/index.ts';
import { GoPanic } from '../go-runtime/panic.ts';
import { paddingBetween } from '../grouping/clusters.ts';
import { syncClusterGeometry } from '../layoutgraph/cluster-geometry.ts';
import { COLUMN, ROW } from '../layoutgraph/cluster.ts';
import type { Cluster, ClusterArrangement } from '../layoutgraph/cluster.ts';
import type { CandidateRejection } from '../layoutgraph/errors.ts';
import {
  edgeLengthCacheEntries,
  restorePlacementCosts,
  snapshotPlacementCosts,
} from '../layoutgraph/graph-costs.ts';
import type { PlacementCostSnapshot } from '../layoutgraph/graph-costs.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import {
  containerPadding,
  fitToBoundingBox,
  fixedBounds,
  positionContainerChildren,
} from '../layoutgraph/node-fit.ts';
import { center, orientation, overlapsAlongDimension } from '../layoutgraph/node-geometry.ts';
import { moveNodeWithChildren } from '../layoutgraph/node-overlap.ts';
import type { Node } from '../layoutgraph/node.ts';
import { clusterRdfsOrder } from '../layoutgraph/refinement-access.ts';
import { MAX_TOPOLOGY_REFERENCES } from '../layoutgraph/structure-limits.ts';
import { ensureTransactionWorkGuard } from '../layoutgraph/run-context.ts';
import type { RunContext } from '../layoutgraph/run-context.ts';
import {
  addOp,
  clearTransaction,
  cloneGeometryTransaction,
  commitTransaction,
  newRequestTransaction,
  originalDimensions,
  restoreGraphState,
  rollbackTransaction,
  updateTransactionState,
} from '../layoutgraph/transaction.ts';
import type { Transaction } from '../layoutgraph/transaction.ts';
import type { GraphState } from '../layoutgraph/transaction-state.ts';
import type { WorkGuard } from '../limits/work.ts';
import { edgeLength } from '../placementcost/index.ts';
import { axisForArrangement, FORWARD_DIRECTION } from './axis.ts';
import { clusterExternalConnectedNodes } from './cluster-connections.ts';
import { reduceGapToNeighbors } from './gapreduction.ts';

/**
 * Go's `optimizeClustersRollback`: what `OptimizeClusters` puts back when it fails: the first
 * transaction's rollback point (it holds every later cluster's entry value), a desired
 * arrangement changed before that point existed, the cell size and the placement costs.
 */
export class OptimizeClustersRollback {
  readonly graph: Graph;
  graphState: GraphState | undefined = undefined;
  desiredArrangement: { cluster: Cluster; arrangement: ClusterArrangement } | undefined = undefined;
  readonly cellSize: number;
  costs: PlacementCostSnapshot | undefined = undefined;

  constructor(graph: Graph) {
    this.graph = graph;
    this.cellSize = graph.cellSize;
  }

  /** Go's `recordDesiredArrangement`. */
  recordDesiredArrangement(cluster: Cluster, arrangement: ClusterArrangement): void {
    if (
      this.graphState !== undefined ||
      this.desiredArrangement !== undefined ||
      cluster.desiredArrangement === arrangement
    ) {
      return;
    }
    this.desiredArrangement = { cluster, arrangement: cluster.desiredArrangement };
  }

  /** Go's `recordGraphState`: keeps the first transaction's rollback point. */
  recordGraphState(txn: Transaction): boolean {
    if (this.graphState !== undefined) return false;
    this.graphState = txn.priorGraphState;
    return true;
  }

  /** Go's `capturePlacementCosts`: once, one unit per edge-length cache entry. */
  capturePlacementCosts(guard: WorkGuard): void {
    if (this.costs !== undefined) return;
    const cacheEntries = edgeLengthCacheEntries(this.graph);
    if (cacheEntries > MAX_TOPOLOGY_REFERENCES) {
      throw new Error(
        `TALA OptimizeClustersTransactions edge-length cache entries exceed limit ${MAX_TOPOLOGY_REFERENCES}`
      );
    }
    for (let i = 0; i < cacheEntries; i++) guard.step();
    this.costs = snapshotPlacementCosts(this.graph);
  }

  /** Go's `restore`. */
  restore(): void {
    if (this.graphState !== undefined) restoreGraphState(this.graph, this.graphState);
    if (this.desiredArrangement !== undefined) {
      this.desiredArrangement.cluster.desiredArrangement = this.desiredArrangement.arrangement;
    }
    this.graph.cellSize = this.cellSize;
    if (this.costs !== undefined) restorePlacementCosts(this.costs);
  }
}

function vesselTopLeft(c: Cluster): { x: number; y: number } {
  const topLeft = c.vessel.topLeft;
  if (topLeft === undefined) throw new GoPanic('TALA cluster vessel has no position');
  return topLeft;
}

/** Go's `alignConnectedNodes`: centres each free outside neighbour on the vessel. */
export function alignConnectedNodes(c: Cluster, horizontally: boolean): void {
  const externalNodes = clusterExternalConnectedNodes(c);
  if (externalNodes.length === 0) return;
  const v = vesselTopLeft(c);
  for (const n of externalNodes) {
    if (n.fixedTopLeft !== undefined) continue;
    // Not too far: only nodes already level with the vessel move.
    if (!overlapsAlongDimension(n, c.vessel, !horizontally, true)) continue;
    const p = n.topLeft as { x: number; y: number };
    let xDelta = 0.0;
    let yDelta = 0.0;
    if (horizontally) xDelta = round(v.x + c.vessel.width / 2 - p.x - n.width / 2);
    else yDelta = round(v.y + c.vessel.height / 2 - p.y - n.height / 2);
    moveNodeWithChildren(n, xDelta, yDelta);
  }
}

/** Go's `alignVessel`: centres the vessel on its outside neighbours' average centre. */
export function alignVessel(c: Cluster, horizontally: boolean): void {
  const externalNodes = clusterExternalConnectedNodes(c);
  if (externalNodes.length === 0) return;
  let avgExternalX = 0.0;
  let avgExternalY = 0.0;
  for (const n of externalNodes) {
    avgExternalX += center(n).x;
    avgExternalY += center(n).y;
  }
  avgExternalX /= externalNodes.length;
  avgExternalY /= externalNodes.length;
  const v = vesselTopLeft(c);
  let xDelta = 0.0;
  let yDelta = 0.0;
  if (horizontally) xDelta = avgExternalX - c.vessel.width / 2 - v.x;
  else yDelta = avgExternalY - c.vessel.height / 2 - v.y;
  v.x += round(xDelta);
  v.y += round(yDelta);
}

/** What `optimizeCluster` returns: Go's `(bool, error)` with a rejection as a value. */
export interface OptimizeClusterResult {
  changed: boolean;
  /** A rejection Go returns as the error (a final commit that did not hold). */
  rejection: CandidateRejection | undefined;
}

/**
 * Go's `optimizeCluster`: a cluster is optimized when it is perpendicular to its edges and
 * aligned with its connected nodes. It flips to the right orientation (around its centre,
 * else its top-left) and, unless `onlyFlip`, aligns.
 */
export function optimizeCluster(
  ctx: RunContext,
  c: Cluster,
  onlyFlip: boolean
): OptimizeClusterResult {
  return optimizeClusterWithRollback(ctx, c, onlyFlip, undefined);
}

/** The arrangement the outside neighbours ask for: rows for vertical edges, columns else. */
function desiredArrangementOf(c: Cluster): ClusterArrangement {
  let horizontalCount = 0;
  let verticalCount = 0;
  for (const externalNode of clusterExternalConnectedNodes(c)) {
    const o = orientation(c.vessel, externalNode);
    if (o === Orientation.NONE) continue;
    if (o === Orientation.Left || o === Orientation.Right) horizontalCount++;
    else if (o === Orientation.Top || o === Orientation.Bottom) verticalCount++;
    else {
      // Diagonal.
      const xDistance = Math.abs(center(externalNode).x - center(c.vessel).x);
      const yDistance = Math.abs(center(externalNode).y - center(c.vessel).y);
      if (xDistance > yDistance) horizontalCount++;
      else if (yDistance > xDistance) verticalCount++;
    }
  }
  if (verticalCount > horizontalCount) return ROW;
  if (horizontalCount > verticalCount) return COLUMN;
  return c.desiredArrangement;
}

/** One optimization's state: Go's locals of `optimizeClusterWithRollback`. */
interface ClusterRun {
  ctx: RunContext;
  c: Cluster;
  graph: Graph;
  rollback: OptimizeClustersRollback | undefined;
  txn: Transaction | undefined;
  ownsRollbackState: boolean;
  changed: boolean;
}

function openTransaction(run: ClusterRun): Transaction {
  const txn = newRequestTransaction(run.graph, run.ctx, { affectContainers: true });
  run.txn = txn;
  if (run.rollback !== undefined) run.ownsRollbackState = run.rollback.recordGraphState(txn);
  return txn;
}

/** The flip's operation: the other arrangement, centred unless `tryCenter` is off. */
function flipOperation(run: ClusterRun, txn: Transaction, tryCenter: () => boolean): void {
  const { c, graph } = run;
  if (c.arrangement === COLUMN) c.arrangement = ROW;
  else if (c.arrangement === ROW) c.arrangement = COLUMN;
  c.padding = paddingBetween(c, true);
  syncClusterGeometry(c);
  if (tryCenter()) {
    // The sync keeps the top-left; centre on the original centre.
    if (c.arrangement === COLUMN) {
      const { height } = originalDimensions(txn, c.vessel);
      moveNodeWithChildren(c.vessel, 0, round((height - c.vessel.height) / 2));
    } else if (c.arrangement === ROW) {
      const { width } = originalDimensions(txn, c.vessel);
      moveNodeWithChildren(c.vessel, round((width - c.vessel.width) / 2), 0);
    }
  }
  const container = c.container;
  if (container?.topLeft !== undefined) {
    const bounds = fixedBounds(graph.containers.get(container) ?? []);
    if (bounds === undefined) throw new GoPanic('TALA cluster container has an unplaced child');
    fitToBoundingBox(container, bounds, containerPadding(graph, container, false));
    positionContainerChildren(container, true);
  }
}

/** Flips the cluster; `false` when neither flip holds (Go returns there). */
function flipCluster(run: ClusterRun): boolean {
  const txn = openTransaction(run);
  let tryCenter = true;
  addOp(txn, () => flipOperation(run, txn, () => tryCenter));
  if (commitTransaction(txn) !== undefined) {
    tryCenter = false;
    if (commitTransaction(txn) !== undefined) return false;
  }
  updateTransactionState(txn);
  clearTransaction(txn);
  run.changed = true;
  return true;
}

const ALIGN_LENGTH = {
  edgeAbductions: undefined,
  includeNodeSizes: true,
  enforceMinimumGap: false,
  penalizeDirection: true,
};

function alignBy(c: Cluster, align: (c: Cluster, horizontally: boolean) => void): void {
  if (c.arrangement === COLUMN) align(c, false);
  else if (c.arrangement === ROW) align(c, true);
}

/** Tries one alignment; its length when it holds, then rolls it back. */
function trialLength(
  run: ClusterRun,
  txn: Transaction,
  align: (c: Cluster, horizontally: boolean) => void
): number | undefined {
  addOp(txn, () => alignBy(run.c, align));
  let length: number | undefined;
  if (commitTransaction(txn) === undefined) {
    try {
      length = edgeLength(run.graph, ALIGN_LENGTH);
    } catch (error) {
      rollbackTransaction(txn);
      clearTransaction(txn);
      throw error;
    }
  }
  rollbackTransaction(txn);
  clearTransaction(txn);
  return length;
}

/** After an alignment, pulls the connected nodes closer. */
function reduceGapsAfterAlign(run: ClusterRun, txn: Transaction): void {
  clearTransaction(txn);
  let current = txn;
  // The first transaction's rollback point is the stage's: detach before a second refresh
  // could reuse it as scratch.
  if (run.ownsRollbackState) current = cloneGeometryTransaction(txn);
  run.txn = current;
  updateTransactionState(current);
  const c = run.c;
  addOp(current, () => {
    reduceGapToNeighbors(run.ctx, c.vessel, undefined, {
      axis: axisForArrangement(c.arrangement),
      direction: FORWARD_DIRECTION,
      attemptRecoverSymmetry: true,
      costTxn: undefined,
    });
  });
  commitTransaction(current);
}

/** The alignment: the vessel moves or its outside nodes do, whichever shortens the edges. */
function alignCluster(run: ClusterRun, guard: WorkGuard): CandidateRejection | undefined {
  const txn = run.txn ?? openTransaction(run);
  run.rollback?.capturePlacementCosts(guard);
  let bestLength = edgeLength(run.graph, ALIGN_LENGTH);
  let moveVessel = false;
  let moveNodes = false;
  const vesselLength = trialLength(run, txn, alignVessel);
  if (vesselLength !== undefined && precisionCompare(vesselLength, bestLength, PRECISION) < 0) {
    bestLength = vesselLength;
    moveVessel = true;
  }
  const nodesLength = trialLength(run, txn, alignConnectedNodes);
  if (nodesLength !== undefined && precisionCompare(nodesLength, bestLength, PRECISION) < 0) {
    moveNodes = true;
  }
  if (moveNodes || moveVessel) {
    addOp(txn, () => alignBy(run.c, moveNodes ? alignConnectedNodes : alignVessel));
    const rejection = commitTransaction(txn);
    if (rejection !== undefined) return rejection;
    run.changed = true;
    reduceGapsAfterAlign(run, txn);
  }
  return undefined;
}

/**
 * Go's `optimizeClusterWithRollback`: `optimizeCluster`, recording into `rollback` what
 * `OptimizeClusters` puts back if a later cluster fails.
 */
export function optimizeClusterWithRollback(
  ctx: RunContext,
  c: Cluster,
  onlyFlip: boolean,
  rollback: OptimizeClustersRollback | undefined
): OptimizeClusterResult {
  const guard = ensureTransactionWorkGuard(ctx);
  const desiredArrangement = desiredArrangementOf(c);
  rollback?.recordDesiredArrangement(c, desiredArrangement);
  c.desiredArrangement = desiredArrangement;
  const graph = c.graph;
  if (graph === undefined) throw new GoPanic('TALA cluster has no graph');
  const run: ClusterRun = {
    ctx,
    c,
    graph,
    rollback,
    txn: undefined,
    ownsRollbackState: false,
    changed: false,
  };
  if (c.arrangement !== desiredArrangement && !flipCluster(run)) {
    return { changed: run.changed, rejection: undefined };
  }
  if (!onlyFlip && c.arrangement === desiredArrangement) {
    const rejection = alignCluster(run, guard);
    return { changed: run.changed, rejection };
  }
  return { changed: run.changed, rejection: undefined };
}

/**
 * Go's `OptimizeClusters`: turns each cluster to the arrangement its connections ask for (a
 * row when they are above or below it) and aligns it, innermost first. Reports whether a
 * cluster changed. A failure puts every cluster back.
 */
export function placementOptimizeClusters(ctx: RunContext, g: Graph): boolean {
  const order = clusterRdfsOrder(g);
  if (order.length === 0) return false;
  return optimizeClustersAtomic(ctx, g, order);
}

/** Go's `optimizeClustersAtomic`: every cluster of `order`, or none. */
function optimizeClustersAtomic(ctx: RunContext, g: Graph, order: readonly Node[]): boolean {
  const rollback = new OptimizeClustersRollback(g);
  let complete = false;
  try {
    let changed = false;
    for (const vessel of order) {
      const cluster = g.clusters.get(vessel);
      if (cluster === undefined) throw new GoPanic('TALA cluster vessel has no cluster');
      const result = optimizeClusterWithRollback(ctx, cluster, false, rollback);
      // Go returns the rejection of a commit it expected to pass as the stage's error.
      if (result.rejection !== undefined) throw new Error(result.rejection);
      if (result.changed) changed = true;
    }
    complete = true;
    return changed;
  } finally {
    if (!complete) rollback.restore();
  }
}
