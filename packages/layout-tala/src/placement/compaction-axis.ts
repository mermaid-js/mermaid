// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/placement/compaction.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/placement/compaction.go (d2 411e9ce52): the
// per-axis steps of compaction: `orderedAlongAxis`, `alongAxisLess`, `inflateAlongAxis`,
// `compactAlongAxis`, `visibilityEdges`, `isVisibilityGraphEdgeBlocked`, `nearestFrom`,
// `compactionFloor`, `globallyFurthestBehind` and `candidateMoves`.
// cspell:ignore sizeless

import { copyPoint } from '../geo/point.ts';
import type { Point } from '../geo/point.ts';
import { round } from '../go-math/index.ts';
import { GoPanic } from '../go-runtime/panic.ts';
import { InvariantError } from '../invariant/errors.ts';
import { newEdge } from '../layoutgraph/edge.ts';
import type { Edge } from '../layoutgraph/edge.ts';
import { CONNECTED_NODE_GAP } from '../layoutgraph/geometry-policy.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { deltaTo, moveNodeAbsWithChildren } from '../layoutgraph/node-overlap.ts';
import { isBlocked, isVisibilityGraphCandidate } from '../layoutgraph/node-routing.ts';
import type { Node } from '../layoutgraph/node.ts';
import { graphHasFixedNode } from '../layoutgraph/node-fit-placement.ts';
import type { OptimizationWorkGuard } from '../limits/optimization.ts';
import { MAX_ENGINE_WORK_UNITS, WorkGuard } from '../limits/work.ts';
import { compareEntityIds } from '../layoutgraph/id.ts';
import type { EdgeAbduction } from '../layoutgraph/cluster.ts';
import { moveNodeToBest } from './moves.ts';
import {
  MAX_COMPACTION_CANDIDATE_COUNT,
  placementSortSliceExact,
  roundToPreviousCellSize,
} from './types.ts';

function tl(node: Node): Point {
  const topLeft = node.topLeft;
  if (topLeft === undefined) throw new GoPanic(`TALA node ${String(node.id)} has no position`);
  return topLeft;
}

/** Go's `orderedAlongAxis`: a copy of the nodes by top-left on the axis, then id. */
export function orderedAlongAxis(graph: Graph, isHorizontal: boolean): Node[] {
  const orderedNodes = [...graph.nodes];
  placementSortSliceExact(orderedNodes, (a, b) => alongAxisLess(a, b, isHorizontal));
  return orderedNodes;
}

/** Go's `alongAxisLess`: by top-left coordinate on the axis, then by id. */
export function alongAxisLess(a: Node, b: Node, isHorizontal: boolean): boolean {
  const at = a.topLeft as Point;
  const bt = b.topLeft as Point;
  const av = isHorizontal ? at.x : at.y;
  const bv = isHorizontal ? bt.x : bt.y;
  if (av === bv) return compareEntityIds(a.id, b.id) < 0;
  return av < bv;
}

/** What one round of `shiftSubgraphs` or `compactAlongAxis` reads. */
export interface ShiftPass {
  graph: Graph;
  isHorizontal: boolean;
  includeSizes: boolean;
  factor: number;
  edgeAbductions: readonly EdgeAbduction[] | undefined;
  vEdges: readonly Edge[];
}

/** What `inflateAlongAxis` reads. */
export interface InflateOptions {
  graph: Graph;
  isHorizontal: boolean;
  includeSizes: boolean;
  factor: number;
  vEdges: readonly Edge[];
  transition: boolean;
}

/** During a transition with fixed nodes, a node without a node behind snaps to a cell. */
function snapToCell(graph: Graph, node: Node, isHorizontal: boolean): void {
  const p = tl(node);
  if (isHorizontal)
    moveNodeAbsWithChildren(node, roundToPreviousCellSize(p.x, graph.cellSize), p.y);
  else moveNodeAbsWithChildren(node, p.x, roundToPreviousCellSize(p.y, graph.cellSize));
}

/** Part of Go's `inflateAlongAxis`: moves `node` forward to `target` on the axis, never back. */
function moveForwardTo(node: Node, target: number, isHorizontal: boolean): void {
  const p = tl(node);
  if (isHorizontal) {
    if (target > p.x) moveNodeAbsWithChildren(node, target, p.y);
  } else if (target > p.y) {
    moveNodeAbsWithChildren(node, p.x, target);
  }
}

/** Part of Go's `inflateAlongAxis`: the loop body for one node. */
function inflateNode(options: InflateOptions, fixed: boolean, node: Node): void {
  const { graph, isHorizontal, includeSizes, factor, vEdges, transition } = options;
  const from = nearestFrom(vEdges, node, isHorizontal, includeSizes);
  if (from === undefined) {
    if (fixed && transition && node.fixedTopLeft === undefined) {
      snapToCell(graph, node, isHorizontal);
    }
    return;
  }
  // Fixed nodes stay, except in the transition from sizeless to sized.
  if (node.fixedTopLeft !== undefined && !transition) return;
  // A transition keeps the temporary overlaps of visibility edges for the next compaction.
  const delta = transition ? CONNECTED_NODE_GAP : deltaTo(node, from, tl(node));
  const floor = compactionFloor({ graph, anchor: from, factor, isHorizontal, includeSizes }, delta);
  const target = includeSizes ? floor * graph.cellSize : floor;
  moveForwardTo(node, target, isHorizontal);
}

/**
 * Go's `inflateAlongAxis`: moves each node forward until it is at least `factor` times its
 * nearest node behind (in the visibility graph) away from it.
 */
export function inflateAlongAxis(options: InflateOptions): void {
  const orderedNodes = orderedAlongAxis(options.graph, options.isHorizontal);
  const fixed = graphHasFixedNode(options.graph);
  for (const node of orderedNodes) inflateNode(options, fixed, node);
}

/**
 * Go's `compactAlongAxis`: each free node moves as far back as it can while it gets closer to
 * its neighbours. Reports whether one moved.
 */
export function compactAlongAxis(pass: ShiftPass, guard: OptimizationWorkGuard): boolean {
  const { graph, isHorizontal, includeSizes, factor, edgeAbductions, vEdges } = pass;
  let changed = false;
  for (const node of orderedAlongAxis(graph, isHorizontal)) {
    if (node.fixedTopLeft !== undefined) continue;
    const possibleMoves: Point[] = candidateMoves({
      graph,
      node,
      factor,
      isHorizontal,
      includeSizes,
      floorDecrease: 0,
      vEdges,
    });
    possibleMoves.push(copyPoint(tl(node)));
    if (moveNodeToBest(graph, node, possibleMoves, edgeAbductions, includeSizes, guard)) {
      changed = true;
    }
  }
  return changed;
}

/**
 * Go's `visibilityEdges`: an edge from each node to each other node it sees along the axis
 * with nothing in between. One unit per pair and per blocker checked.
 */
export function visibilityEdges(
  graph: Graph,
  isHorizontal: boolean,
  includeSizes: boolean
): Edge[] {
  const guard = new WorkGuard('CompactionVisibility', MAX_ENGINE_WORK_UNITS, graph.renderBudget);
  const edges: Edge[] = [];
  for (const node of graph.nodes) {
    guard.step();
    for (const otherNode of graph.nodes) {
      guard.step();
      if (node.id === otherNode.id) continue;
      const delta = deltaTo(node, otherNode, tl(node));
      if (!isVisibilityGraphCandidate(node, isHorizontal, true, includeSizes, otherNode, delta)) {
        continue;
      }
      const blocked = isVisibilityGraphEdgeBlocked(
        graph,
        isHorizontal,
        includeSizes,
        node,
        otherNode,
        guard
      );
      if (!blocked) edges.push(newEdge(node, otherNode));
    }
  }
  return edges;
}

/** Go's `isVisibilityGraphEdgeBlocked`: another node stands between the two. */
export function isVisibilityGraphEdgeBlocked(
  graph: Graph,
  isHorizontal: boolean,
  includeSizes: boolean,
  nodeA: Node,
  nodeB: Node,
  guard: WorkGuard
): boolean {
  for (const node of graph.nodes) {
    guard.step();
    if (node.id === nodeA.id || node.id === nodeB.id) continue;
    if (isBlocked(node, nodeA, nodeB, includeSizes, isHorizontal)) return true;
  }
  return false;
}

/** Go's `nearestFrom`: the source of an edge into `node` that reaches furthest forward. */
export function nearestFrom(
  edges: readonly Edge[],
  node: Node,
  isHorizontal: boolean,
  includeSizes: boolean
): Node | undefined {
  let nearestBehind: Node | undefined;
  let largestBehindDistance = -Infinity;
  for (const edge of edges) {
    if (edge.to !== node) continue;
    const from = edge.from;
    const p = tl(from);
    let value: number;
    if (isHorizontal) value = includeSizes ? p.x + from.width : p.x;
    else value = includeSizes ? p.y + from.height : p.y;
    if (value > largestBehindDistance) {
      largestBehindDistance = value;
      nearestBehind = from;
    }
  }
  return nearestBehind;
}

/** The anchor of `compactionFloor` and the axis it is measured on. */
export interface FloorOptions {
  graph: Graph;
  anchor: Node;
  factor: number;
  isHorizontal: boolean;
  includeSizes: boolean;
}

/**
 * Go's `compactionFloor`: the least value on the axis a node may take behind `anchor`, in
 * cells when `includeSizes`, at least `padding` beyond the anchor's far side.
 */
export function compactionFloor(options: FloorOptions, padding: number): number {
  const { graph, anchor, factor, isHorizontal, includeSizes } = options;
  const p = tl(anchor);
  const start = isHorizontal ? p.x : p.y;
  const size = isHorizontal ? anchor.width : anchor.height;
  let floor = includeSizes
    ? Math.ceil((start + factor * size) / graph.cellSize)
    : start + Math.floor(factor);
  if (includeSizes) {
    const anchorVal = start + size;
    while (floor * graph.cellSize - anchorVal <= padding) floor += 1;
  }
  return floor;
}

/** Go's `globallyFurthestBehind`: the first node with the least top-left on the axis. */
export function globallyFurthestBehind(graph: Graph, isHorizontal: boolean): Node {
  let furthest = graph.nodes[0];
  if (furthest === undefined) throw new GoPanic('TALA compaction requires a node');
  for (const n of graph.nodes) {
    const value = isHorizontal ? tl(n).x : tl(n).y;
    const best = isHorizontal ? tl(furthest).x : tl(furthest).y;
    if (value < best) furthest = n;
  }
  return furthest;
}

/** What `candidateMoves` reads. */
export interface CandidateMoveOptions {
  graph: Graph;
  node: Node;
  factor: number;
  isHorizontal: boolean;
  includeSizes: boolean;
  /** Only safe for the node that is the globally furthest behind. */
  floorDecrease: number;
  vEdges: readonly Edge[];
}

/** Part of Go's `candidateMoves`: `behind` is on another line across the axis than `node`. */
function onAnotherLine(
  node: Node,
  behind: Node,
  isHorizontal: boolean,
  includeSizes: boolean
): boolean {
  const b = tl(behind);
  const n = tl(node);
  if (isHorizontal) {
    return includeSizes ? b.y > n.y + node.height || b.y + behind.height < n.y : b.y !== n.y;
  }
  return includeSizes ? b.x > n.x + node.width || b.x + behind.width < n.x : b.x !== n.x;
}

/** The floor of `candidateMoves`: the node behind's own start when it is level or apart. */
function candidateFloor(options: CandidateMoveOptions, nearestBehind: Node): number {
  const { graph, node, factor, isHorizontal, includeSizes } = options;
  const delta = deltaTo(node, nearestBehind, tl(node));
  const floor = compactionFloor(
    { graph, anchor: nearestBehind, factor, isHorizontal, includeSizes },
    delta
  );
  const hasFixed = graphHasFixedNode(graph);
  const b = tl(nearestBehind);
  const n = tl(node);
  // Same position, or a node on another line: no size buffer.
  const anotherAxis = onAnotherLine(node, nearestBehind, isHorizontal, includeSizes);
  const bAlong = isHorizontal ? b.x : b.y;
  const nAlong = isHorizontal ? n.x : n.y;
  if (bAlong !== nAlong && !anotherAxis) return floor;
  if (!includeSizes) return bAlong;
  // With fixed positions the floor may not be exactly on a cell.
  return hasFixed ? round(bAlong / graph.cellSize) : bAlong / graph.cellSize;
}

/**
 * Go's `candidateMoves`: the points from the compaction floor behind the node up to the node
 * itself, one cell (or one unit) apart.
 */
export function candidateMoves(options: CandidateMoveOptions): Point[] {
  const { graph, node, isHorizontal, includeSizes, floorDecrease, vEdges } = options;
  const guard = new WorkGuard('CompactionCandidates', MAX_ENGINE_WORK_UNITS, graph.renderBudget);
  // A node at the start of a visibility-graph chain compacts toward the furthest behind.
  const nearestBehind =
    nearestFrom(vEdges, node, isHorizontal, includeSizes) ??
    globallyFurthestBehind(graph, isHorizontal);
  const floor = candidateFloor(options, nearestBehind);
  // Every node includes at least itself.
  const n = tl(node);
  const nAlong = isHorizontal ? n.x : n.y;
  const ceil = includeSizes ? nAlong / graph.cellSize : nAlong;
  const start = floor - floorDecrease;
  if (!Number.isFinite(start) || !Number.isFinite(ceil)) {
    throw new InvariantError('compaction candidate range is not finite');
  }
  if (start <= ceil) {
    const count = Math.floor(ceil - start) + 1;
    if (count > MAX_COMPACTION_CANDIDATE_COUNT) {
      throw new Error(
        `TALA compaction candidate count ${count.toFixed(0)} exceeds limit ${MAX_COMPACTION_CANDIDATE_COUNT}`
      );
    }
  }
  const positions: Point[] = [];
  for (let i = start; i <= ceil; i++) {
    guard.step();
    const value = includeSizes ? i * graph.cellSize : i;
    positions.push(isHorizontal ? { x: value, y: n.y } : { x: n.x, y: value });
  }
  return positions;
}
