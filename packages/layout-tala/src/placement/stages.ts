// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/placement/stages.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/placement/stages.go (d2 411e9ce52): the node
// placement stages `Prescale` (with `scaleBasedOnEdges` and `talaFontSizes`), `Prepare`,
// `Place`, `NormalizeGaps` (with its rollback) and `Pad` (#1471); `ReservePortLengths`,
// `Align`, `Swap`, `TransposeAll` and `Normalize` (#1472).
// cspell:ignore gapreduction Noops noops

import { GoPanic } from '../go-runtime/panic.ts';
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
import { edgeLabelTopLeft } from '../layoutgraph/edge-labels.ts';
import type { EntityId } from '../layoutgraph/id.ts';
import { graphHasFixedNode } from '../layoutgraph/node-fit-placement.ts';
import {
  newRequestTransaction,
  preservePriorGraphState,
  releaseTransaction,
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
import { placementAlignAxes } from './alignment.ts';
import { BACKWARD_DIRECTION, FORWARD_DIRECTION, HORIZONTAL_AXIS, VERTICAL_AXIS } from './axis.ts';
import { direct } from './direct.ts';
import { swapOptimize } from './swap.ts';
import { placementTranspose } from './transpose.ts';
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

/**
 * Go's `ReservePortLengths`: grows ordinary rectangles on their unconstrained side to the
 * measured port demand in `lengths`. Prescale keeps their font size.
 */
export function reservePortLengths(graph: Graph, lengths: ReadonlyMap<EntityId, number>): void {
  for (const n of graph.nodes) {
    const length = lengths.get(n.id);
    if (length === undefined) continue;
    if (n.desiredHeight !== undefined && n.desiredWidth === undefined) {
      n.width = Math.max(n.width, length);
    } else if (n.desiredWidth !== undefined && n.desiredHeight === undefined) {
      n.height = Math.max(n.height, length);
    }
  }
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
    if (topLeft === undefined) throw new GoPanic(`TALA node ${String(node.id)} has no position`);
    topLeft.x += PLACEMENT_PADDING;
    topLeft.y += PLACEMENT_PADDING;
  }
}

/** Go's `Align`: `alignAxes` until it changes nothing, at most 100 times. */
export function placementAlign(ctx: RunContext, graph: Graph): void {
  if (graph.cellSize === 0) computeCellSize(graph);
  const txn = newRequestTransaction(graph, ctx, { affectContainers: true });
  try {
    for (let i = 0; i < 100; i++) {
      if (!placementAlignAxes(ctx, graph, txn)) break;
    }
  } finally {
    releaseTransaction(txn);
  }
}

/** Go's `Swap`: up to four rounds of `swapOptimize`, then `direct` with the edge-length check. */
export function placementSwap(ctx: RunContext, graph: Graph): void {
  computeCellSize(graph);
  for (let i = 0; i < 4; i++) {
    if (!swapOptimize(ctx, graph.nodes, graph)) break;
  }
  direct(ctx, graph, graph.nodes, undefined, { checkEdgeLength: true });
}

/** Go's `TransposeAll`: `transpose` on every node, without abductions. */
export function transposeAll(ctx: RunContext, graph: Graph): void {
  computeCellSize(graph);
  for (const node of graph.nodes) placementTranspose(ctx, graph, node, undefined);
}

/** The lowest coordinates of the drawing, floored for routes and edge labels. */
function drawingMinimum(graph: Graph): { x: number; y: number } {
  let minX = Infinity;
  let minY = Infinity;
  for (const node of graph.nodes) {
    const topLeft = node.topLeft;
    if (topLeft === undefined) throw new GoPanic(`TALA node ${String(node.id)} has no position`);
    minX = Math.min(minX, topLeft.x);
    minY = Math.min(minY, topLeft.y);
  }
  for (const edge of graph.edges) {
    for (const point of edge.points) {
      minX = Math.min(minX, Math.floor(point.x));
      minY = Math.min(minY, Math.floor(point.y));
    }
    const label = edge.label;
    if (label === undefined) continue;
    const topLeft = edgeLabelTopLeft(edge, label.position, label.width, label.height);
    // Go dereferences the point: a label without one is a broken graph.
    if (topLeft === undefined) throw new GoPanic(`TALA edge ${String(edge.id)} label has no point`);
    minX = Math.min(minX, Math.floor(topLeft.x));
    minY = Math.min(minY, Math.floor(topLeft.y));
  }
  return { x: minX, y: minY };
}

/**
 * Go's `Normalize`: moves the drawing so its top-left is at the origin, or, with a pinned
 * node, by `PLACEMENT_PADDING` back from `Pad`.
 */
export function placementNormalize(graph: Graph): void {
  const min = graphHasFixedNode(graph)
    ? { x: PLACEMENT_PADDING, y: PLACEMENT_PADDING }
    : drawingMinimum(graph);
  for (const node of graph.nodes) {
    const topLeft = node.topLeft;
    if (topLeft === undefined) throw new GoPanic(`TALA node ${String(node.id)} has no position`);
    topLeft.x -= min.x;
    topLeft.y -= min.y;
  }
  for (const edge of graph.edges) {
    for (const point of edge.points) {
      point.x -= min.x;
      point.y -= min.y;
    }
  }
}
