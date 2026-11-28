// Ported from d2 d2layouts/d2talalayout/internal/placement/stages.go (d2 411e9ce52): the node
// placement stages `Prescale` (with `scaleBasedOnEdges` and `talaFontSizes`), `Prepare`,
// `Place`, `NormalizeGaps` (with its rollback) and `Pad`. `Normalize`, `Align`, `Swap`,
// `TransposeAll` and `ReservePortLengths` come with #1472.
// cspell:ignore gapreduction Noops noops

import { InvariantError } from '../invariant/errors.ts';
import { initialize } from '../labeling/model.ts';
import { syncClusters } from '../layoutgraph/cluster-geometry.ts';
import { computeCellSize } from '../layoutgraph/graph-cell-size.ts';
import { resetTurnCost, restoreRoutingCosts, routingCosts } from '../layoutgraph/graph-costs.ts';
import type { RoutingCostState } from '../layoutgraph/graph-costs.ts';
import { allDescendantNodes } from '../layoutgraph/graph-placement.ts';
import { containerRdfsOrder } from '../layoutgraph/graph.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import {
  restoreNodeGraphOwnership,
  snapshotNodeGraphOwnership,
} from '../layoutgraph/node-graph-ownership.ts';
import type { NodeGraphOwnershipSnapshot } from '../layoutgraph/node-graph-ownership.ts';
import { isTable, adjacent } from '../layoutgraph/node-geometry.ts';
import { isClass } from '../layoutgraph/node-placement-access.ts';
import { computeNodeSpacing } from '../layoutgraph/node-spacing.ts';
import type { Node } from '../layoutgraph/node.ts';
import { ensureTransactionWorkGuard } from '../layoutgraph/run-context.ts';
import type { RunContext } from '../layoutgraph/run-context.ts';
import { syncSequences } from '../layoutgraph/sequence-geometry.ts';
import {
  newRequestTransaction,
  preservePriorGraphState,
  restoreGraphState,
  restoreTransactionPlacementCosts,
} from '../layoutgraph/transaction.ts';
import type { Transaction } from '../layoutgraph/transaction.ts';
import type { GraphState } from '../layoutgraph/transaction-state.ts';
import { computeOffsets } from '../loops/loops.ts';
import { SIDE_EDGE_SPACING } from '../placementcost/index.ts';
import { commonUncleSiblings } from '../proximity/common-uncle.ts';
import { aspectRatio1 } from '../shape/fit.ts';
import type { LayoutAxis } from './axis.ts';
import { BACKWARD_DIRECTION, FORWARD_DIRECTION, HORIZONTAL_AXIS, VERTICAL_AXIS } from './axis.ts';
import { orientationContext } from './container-orientation.ts';
import { GapNoopReplay } from './gap-noop-replay.ts';
import { placementGapNormalization } from './gapreduction.ts';
import { placeNodes } from './node-placement.ts';
import { PLACEMENT_PADDING } from './tuning.ts';

/** Go's `Prescale`: square shapes become square, then nodes grow for their edges. */
export function placementPrescale(graph: Graph): void {
  for (const node of graph.nodes) {
    if (aspectRatio1(node.shape)) {
      const size = Math.max(node.width, node.height);
      node.width = size;
      node.height = size;
    }
    scaleBasedOnEdges(node);
  }
}

/** The most edges on one side of the node: per neighbour, or spread over up to four sides. */
function edgesPerSideOf(node: Node): number {
  const edgeCounts = new Map<Node, number>();
  for (const edge of node.edges) {
    const other = adjacent(node, edge);
    if (other !== node) edgeCounts.set(other, (edgeCounts.get(other) ?? 0) + 1);
  }
  let totalEdges = 0;
  let maxEdgesToAdjacent = 0;
  for (const count of edgeCounts.values()) {
    totalEdges += count;
    maxEdgesToAdjacent = Math.max(maxEdgesToAdjacent, count);
  }
  let edgesPerSide = maxEdgesToAdjacent;
  const sides = Math.min(4, edgeCounts.size);
  if (sides > 0)
    edgesPerSide = Math.max(edgesPerSide, Math.trunc((totalEdges + sides - 1) / sides));
  return edgesPerSide;
}

/** The supported font size whose ratio to the node's is closest to `minRatio`. */
function closestFontSize(fontSize: number, minRatio: number): { size: number; ratio: number } {
  let bestRatio = 1.0;
  let best = fontSize;
  let closestDistance = Infinity;
  for (const size of talaFontSizes()) {
    const fontRatio = size / fontSize;
    const distance = Math.abs(fontRatio - minRatio);
    if (distance < closestDistance) {
      best = size;
      closestDistance = distance;
      bestRatio = fontRatio;
    }
  }
  return { size: best, ratio: bestRatio };
}

/** Part of Go's `scaleBasedOnEdges`: a free node with edges and no authored size. */
function mayScaleByEdges(node: Node): boolean {
  return !(
    node.fixedTopLeft !== undefined ||
    node.desiredWidth !== undefined ||
    node.desiredHeight !== undefined ||
    isTable(node) ||
    isClass(node) ||
    node.edges.length === 0
  );
}

/** Part of Go's `scaleBasedOnEdges`: grows the node to `minLength`; returns the ratios. */
function growToSideLength(node: Node, minLength: number): { xRatio: number; yRatio: number } {
  let xRatio = 1.0;
  let yRatio = 1.0;
  if (aspectRatio1(node.shape)) {
    if (node.width < minLength) {
      xRatio = minLength / node.width;
      yRatio = minLength / node.height;
      node.width = minLength;
      node.height = minLength;
    }
    return { xRatio, yRatio };
  }
  if (node.width < minLength) {
    xRatio = minLength / node.width;
    node.width = minLength;
  }
  if (node.height < minLength) {
    yRatio = minLength / node.height;
    node.height = minLength;
  }
  return { xRatio, yRatio };
}

/** Part of Go's `scaleBasedOnEdges`: the font, the label and maybe the node scale to a size. */
function scaleFont(node: Node, fontSize: number, minLength: number, minRatio: number): void {
  const { size, ratio: bestRatio } = closestFontSize(fontSize, minRatio);
  if (bestRatio > minRatio) {
    const length = Math.ceil((minLength * bestRatio) / minRatio);
    if (node.width < length) node.width = length;
    if (node.height < length) node.height = length;
  }
  node.fontSize = size;
  if (node.label !== undefined) {
    node.label.width = Math.ceil(node.label.width * bestRatio);
    node.label.height = Math.ceil(node.label.height * bestRatio);
  }
}

/**
 * Go's `scaleBasedOnEdges`: a free node with several edges on a side grows so they fit
 * `SIDE_EDGE_SPACING` apart, and its font and label scale with it to a supported size.
 */
function scaleBasedOnEdges(node: Node): void {
  if (!mayScaleByEdges(node)) return;
  const edgesPerSide = edgesPerSideOf(node);
  if (edgesPerSide === 1) return;
  const minLength = (edgesPerSide + 1) * SIDE_EDGE_SPACING;
  if (minLength < Math.min(node.width, node.height)) return;
  const { xRatio, yRatio } = growToSideLength(node, minLength);
  if (node.fontSize === undefined) return;
  scaleFont(node, node.fontSize, minLength, Math.min(xRatio, yRatio));
}

/** Go's `talaFontSizes`: the font sizes the adapter supports, a fresh list each call. */
function talaFontSizes(): number[] {
  return [13, 14, 16, 20, 24, 28, 32];
}

/** Go's `Prepare`: loop offsets, fixed labels and node spacing before placement. */
export function placementPrepare(graph: Graph): void {
  computeOffsets(graph);
  initialize(graph);
  computeNodeSpacing(graph);
}

/** Go's `Place`: places every node, then gives each its graph back. */
export function placementPlace(
  ctx: RunContext,
  graph: Graph | undefined,
  seed: bigint | number
): void {
  if (graph === undefined) throw new InvariantError('Place requires a graph');
  const priorCommonUncleSiblings = graph.commonUncleSiblings;
  let ownership: NodeGraphOwnershipSnapshot | undefined;
  let complete = false;
  try {
    graph.commonUncleSiblings = commonUncleSiblings(graph);
    ownership = snapshotNodeGraphOwnership(graph);
    const placeCtx = orientationContext(ctx, graph);
    placeNodes(placeCtx, graph, undefined, seed, undefined, []);
    const nodes: Node[] = [];
    for (const node of graph.nodes) nodes.push(node, ...allDescendantNodes(graph, node, true));
    for (const node of nodes) node.graph = graph;
    computeCellSize(graph);
    resetTurnCost(graph);
    complete = true;
  } finally {
    if (complete) {
      // A placement that succeeded keeps no proximity hints.
      graph.commonUncleSiblings = undefined;
    } else {
      if (ownership !== undefined) restoreNodeGraphOwnership(ownership);
      graph.commonUncleSiblings = priorCommonUncleSiblings;
    }
  }
}

/** Go's `normalizeGapsRollback`. */
interface NormalizeGapsRollback {
  graph: Graph;
  txn: Transaction;
  graphState: GraphState;
  cellSize: number;
  routingCosts: RoutingCostState;
}

/** Go's `(*normalizeGapsRollback).restore`. */
function restoreNormalizeGaps(rollback: NormalizeGapsRollback): void {
  restoreGraphState(rollback.graph, rollback.graphState);
  rollback.graph.cellSize = rollback.cellSize;
  if (!restoreTransactionPlacementCosts(rollback.txn)) {
    restoreRoutingCosts(rollback.graph, rollback.routingCosts);
  }
}

/** Go's `NormalizeGaps`: the `GapNormalization` stage. Reports whether a gap changed. */
export function normalizeGaps(ctx: RunContext, graph: Graph): boolean {
  return normalizeGapsReplaying(ctx, graph, true);
}

/**
 * Go's unexported `normalizeGaps`: `NormalizeGaps`; `replayNoops` false runs every no-op
 * transaction for real, which tests use as the reference. Puts the graph back if it throws.
 */
export function normalizeGapsReplaying(
  ctx: RunContext,
  graph: Graph,
  replayNoops: boolean
): boolean {
  const guard = ensureTransactionWorkGuard(ctx);
  const txn = newRequestTransaction(graph, ctx, { affectContainers: true });
  const rollback: NormalizeGapsRollback = {
    graph,
    txn,
    graphState: preservePriorGraphState(txn),
    cellSize: graph.cellSize,
    routingCosts: routingCosts(graph),
  };
  let complete = false;
  try {
    // Every pass uses `txn` and nothing else changes the graph between passes, so the no-op
    // replay state carries over.
    const noops = new GapNoopReplay(guard, !replayNoops);
    const bidirectional = (nodes: readonly Node[], axis: LayoutAxis): boolean => {
      const forward = placementGapNormalization(ctx, nodes, txn, graph, {
        axis,
        direction: FORWARD_DIRECTION,
        costTxn: txn,
        noops,
      });
      const backward = placementGapNormalization(ctx, nodes, txn, graph, {
        axis,
        direction: BACKWARD_DIRECTION,
        costTxn: txn,
        noops,
      });
      return forward || backward;
    };
    let changed = false;
    for (const container of containerRdfsOrder(graph, undefined, guard)) {
      const nodes = allDescendantNodes(graph, container, false);
      for (const axis of [HORIZONTAL_AXIS, VERTICAL_AXIS]) {
        const current = bidirectional(nodes, axis);
        changed = changed || current;
      }
    }
    for (const axis of [HORIZONTAL_AXIS, VERTICAL_AXIS]) {
      const current = bidirectional(graph.nodes, axis);
      changed = changed || current;
    }
    resetTurnCost(graph);
    syncSequences(graph);
    syncClusters(graph);
    complete = true;
    return changed;
  } finally {
    if (!complete) restoreNormalizeGaps(rollback);
  }
}

/** Go's `Pad`: moves every node `PLACEMENT_PADDING` right and down. */
export function placementPad(graph: Graph): void {
  for (const node of graph.nodes) {
    const topLeft = node.topLeft;
    if (topLeft === undefined) throw new TypeError(`TALA node ${String(node.id)} has no position`);
    topLeft.x += PLACEMENT_PADDING;
    topLeft.y += PLACEMENT_PADDING;
  }
}
