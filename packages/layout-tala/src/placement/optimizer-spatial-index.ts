// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/placement/optimizer_spatial_index.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/placement/optimizer_spatial_index.go (d2
// 411e9ce52): the sized optimizer's spatial index (`optimizerSpatialIndex`: the occupancy table
// of top-left points and, for graphs of 96 nodes or more, an interval tree over the node boxes)
// and the optimizer's indexed checks (`rebuildSpatialIndex`, `indexedIsOccupied`,
// `indexedDoesOverlap`, `nodeMayMoveDescendants`, `indexedCanMove`).
//
// The index changes what the checks charge (one unit for an occupancy lookup where the scan
// charges one per node), so it is ported with every charge. Go's open-addressing occupancy table
// is a map keyed by the point: its keys compare with `==` (-0 equals +0) and the first node in
// graph order wins, which a `Map` keyed by value gives as well. Go's `optimizerPoll` only
// answers context polls (`guard.Finish()`), which the port does not have.
// cspell:ignore optim unpositioned

import type { Point } from '../geo/point.ts';
import { GoPanic } from '../go-runtime/panic.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { isClusterVessel, isContainerNode } from '../layoutgraph/node-geometry.ts';
import { deltaTo } from '../layoutgraph/node-overlap.ts';
import type { Node } from '../layoutgraph/node.ts';
import type { OptimizationWorkGuard } from '../limits/optimization.ts';
import { MAX_ENGINE_NODES } from '../limits/work.ts';
import {
  optimizerCanMove,
  optimizerDoesOverlap,
  optimizerIsOccupied,
} from './optimization-guard.ts';
import type { SizedOptimizer } from './sized-optimizer.ts';
import { sortStableFunc } from '../xsort/index.ts';

/** Go's `optimizerSpatialIndexMinNodes`: the interval tree is used from this many nodes. */
const OPTIMIZER_SPATIAL_INDEX_MIN_NODES = 96;

/** Go's `optimizerSpatialEntry`: a node box with its graph index. */
export interface OptimizerSpatialEntry {
  graphIndex: number;
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/**
 * Go's `optimizerSpatialIndex`: rebuilt once for each node the sized optimizer considers. The
 * candidate evaluation may move that node, but every other box stays where it is; queries skip
 * the moving node by identity.
 */
export class OptimizerSpatialIndex {
  graph: Graph | undefined = undefined;
  nodeCount = 0;
  occupancyUsable = false;
  spatialUsable = false;
  entries: OptimizerSpatialEntry[] = [];
  maxRight: number[] = [];
  candidates: number[] = [];
  /** Each finite top-left point to the first graph node (in graph order) placed there. */
  occupied = new Map<number, Map<number, number>>();

  /** Go's `occupancyLookup`: the graph index stored for the point, if any. */
  occupancyLookup(x: number, y: number): [number, boolean] {
    const index = this.occupied.get(x)?.get(y);
    return index === undefined ? [0, false] : [index, true];
  }

  /** Go's `occupancyInsert`: keeps the first node in graph order for a point. */
  occupancyInsert(x: number, y: number, graphIndex: number): void {
    let row = this.occupied.get(x);
    if (row === undefined) {
      row = new Map();
      this.occupied.set(x, row);
    }
    if (!row.has(y)) row.set(y, graphIndex);
  }

  /** Go's `(*optimizerSpatialIndex).rebuild`. */
  rebuild(graph: Graph, guard: OptimizationWorkGuard): void {
    if (graph.nodes.length > MAX_ENGINE_NODES) {
      throw new Error(
        `TALA ${guard.location} spatial index node count exceeds limit ${MAX_ENGINE_NODES}`
      );
    }
    this.graph = graph;
    this.nodeCount = graph.nodes.length;
    this.occupancyUsable = true;
    this.spatialUsable = graph.nodes.length >= OPTIMIZER_SPATIAL_INDEX_MIN_NODES;
    this.entries = [];
    this.candidates = [];
    this.occupied = new Map();

    for (let graphIndex = 0; graphIndex < graph.nodes.length; graphIndex++) {
      guard.step();
      const node = graph.nodes[graphIndex];
      if (node === undefined) throw new Error(`TALA ${guard.location} found a nil graph node`);
      const topLeft = node.topLeft;
      if (topLeft === undefined) continue;
      if (!optimizerIndexFinite(topLeft.x) || !optimizerIndexFinite(topLeft.y)) {
        this.occupancyUsable = false;
        this.spatialUsable = false;
        continue;
      }
      this.occupancyInsert(topLeft.x, topLeft.y, graphIndex);
      if (!this.spatialUsable) continue;
      if (!optimizerIndexFiniteBox(node)) {
        // The legacy predicates behave unusually for NaN, infinities and negative sizes: keep
        // that behaviour by using their full scan.
        this.spatialUsable = false;
        continue;
      }
      this.entries.push({
        graphIndex,
        left: topLeft.x,
        top: topLeft.y,
        right: topLeft.x + node.width,
        bottom: topLeft.y + node.height,
      });
    }

    if (!this.spatialUsable || this.entries.length === 0) return;
    guard.addSort(this.entries.length);
    // Go's xsort.StableFunc.
    sortStableFunc(this.entries, (a, b) => {
      if (a.left !== b.left) {
        if (a.left < b.left) return -1;
        if (b.left < a.left) return 1;
        return 0;
      }
      return a.graphIndex - b.graphIndex;
    });
    this.maxRight = Array.from({ length: 4 * this.entries.length }, () => 0);
    this.buildMaxRight(1, 0, this.entries.length);
  }

  /** Go's `buildMaxRight`. */
  buildMaxRight(treeIndex: number, low: number, high: number): number {
    if (high - low === 1) {
      const right = (this.entries[low] as OptimizerSpatialEntry).right;
      this.maxRight[treeIndex] = right;
      return right;
    }
    const middle = low + Math.trunc((high - low) / 2);
    const leftMax = this.buildMaxRight(treeIndex * 2, low, middle);
    const rightMax = this.buildMaxRight(treeIndex * 2 + 1, middle, high);
    const value = Math.max(leftMax, rightMax);
    this.maxRight[treeIndex] = value;
    return value;
  }

  /** Go's `query`: the graph indices of boxes meeting the rectangle, in graph order. */
  query(
    left: number,
    top: number,
    right: number,
    bottom: number,
    guard: OptimizationWorkGuard
  ): number[] {
    this.candidates = [];
    if (!this.spatialUsable || this.entries.length === 0) return this.candidates;
    this.queryTree(
      { treeIndex: 1, low: 0, high: this.entries.length },
      [left, top, right, bottom],
      guard
    );
    guard.addSort(this.candidates.length);
    // Go's sort.Ints: equal integers cannot be told apart, so any sort gives Go's order.
    this.candidates.sort((a, b) => a - b);
    return this.candidates;
  }

  /** Go's `queryTree`. `rect` is (left, top, right, bottom). */
  queryTree(
    span: { treeIndex: number; low: number; high: number },
    rect: readonly [number, number, number, number],
    guard: OptimizationWorkGuard
  ): void {
    guard.step();
    const { treeIndex, low, high } = span;
    const [left, top, right, bottom] = rect;
    if (
      low >= high ||
      (this.maxRight[treeIndex] as number) < left ||
      (this.entries[low] as OptimizerSpatialEntry).left > right
    ) {
      return;
    }
    if (high - low === 1) {
      const entry = this.entries[low] as OptimizerSpatialEntry;
      if (
        entry.left <= right &&
        entry.right >= left &&
        entry.top <= bottom &&
        entry.bottom >= top
      ) {
        this.candidates.push(entry.graphIndex);
      }
      return;
    }
    const middle = low + Math.trunc((high - low) / 2);
    this.queryTree({ treeIndex: treeIndex * 2, low, high: middle }, rect, guard);
    this.queryTree({ treeIndex: treeIndex * 2 + 1, low: middle, high }, rect, guard);
  }

  /**
   * Go's `(*optimizerSpatialIndex).isOccupied`: the first node whose top-left is at `point`, or
   * `undefined` (Go's second result is whether there is one).
   */
  isOccupied(graph: Graph, point: Point, guard: OptimizationWorkGuard): Node | undefined {
    if (
      this.graph !== graph ||
      this.nodeCount !== graph.nodes.length ||
      !this.occupancyUsable ||
      !optimizerIndexFinite(point.x) ||
      !optimizerIndexFinite(point.y)
    ) {
      return optimizerIsOccupied(graph, point, guard);
    }
    guard.step();
    const [graphIndex, found] = this.occupancyLookup(point.x, point.y);
    if (!found) return undefined;
    if (graphIndex < 0 || graphIndex >= graph.nodes.length) {
      throw new Error(`TALA ${guard.location} spatial occupancy index is stale`);
    }
    return graph.nodes[graphIndex];
  }

  /** Go's `(*optimizerSpatialIndex).doesOverlap`. */
  doesOverlap(
    node: Node,
    at: Point | undefined,
    exceptions: readonly Node[] | undefined,
    guard: OptimizationWorkGuard
  ): boolean {
    const { graph, point } = checkOverlapInputs(node, at, exceptions, guard);
    if (!this.indexAnswers(node, point)) {
      return optimizerDoesOverlap(node, point, exceptions, guard);
    }
    const maxSafeDelta = 500.0;
    const candidates = this.query(
      point.x - maxSafeDelta,
      point.y - maxSafeDelta,
      point.x + node.width + maxSafeDelta,
      point.y + node.height + maxSafeDelta,
      guard
    );
    const right = point.x + node.width;
    const bottom = point.y + node.height;
    for (const graphIndex of candidates) {
      guard.step();
      const otherNode = graph.nodes[graphIndex] as Node;
      if (otherNode === node) continue;
      if (isException(otherNode, exceptions, guard)) continue;
      const other = otherNode.topLeft;
      if (other === undefined) continue;
      // The interval query is only a broad phase: keep the directional spacing and the strict
      // comparisons.
      guard.add(node.edges.length);
      const delta = deltaTo(node, otherNode, point);
      if (
        point.x < other.x + otherNode.width + delta &&
        right + delta > other.x &&
        point.y < other.y + otherNode.height + delta &&
        bottom + delta > other.y
      ) {
        return true;
      }
    }
    return false;
  }

  /** The interval tree answers `doesOverlap` for `node` at `point` (Go's inline condition). */
  private indexAnswers(node: Node, point: Point): boolean {
    const graph = node.graph as Graph;
    return (
      this.graph === graph &&
      this.nodeCount === graph.nodes.length &&
      this.spatialUsable &&
      optimizerIndexFinite(point.x) &&
      optimizerIndexFinite(point.y) &&
      optimizerIndexFinite(node.width) &&
      optimizerIndexFinite(node.height) &&
      node.width >= 0 &&
      node.height >= 0 &&
      optimizerIndexFinite(point.x + node.width) &&
      optimizerIndexFinite(point.y + node.height)
    );
  }
}

/** `doesOverlap`'s exception scan: one step per exception looked at. */
function isException(
  otherNode: Node,
  exceptions: readonly Node[] | undefined,
  guard: OptimizationWorkGuard
): boolean {
  for (const exception of exceptions ?? []) {
    guard.step();
    if (exception === otherNode) return true;
  }
  return false;
}

/** Go's `nonNilEquals` (types.go): two points are equal by value. */
function nonNilEquals(first: Point, second: Point): boolean {
  return first.x === second.x && first.y === second.y;
}

/** Go's `optimizerIndexFinite`. */
export function optimizerIndexFinite(value: number): boolean {
  return Number.isFinite(value);
}

/** Go's `optimizerIndexFiniteBox`. */
export function optimizerIndexFiniteBox(node: Node | undefined): boolean {
  const topLeft = node?.topLeft;
  if (node === undefined || topLeft === undefined || node.width < 0 || node.height < 0) {
    return false;
  }
  return (
    optimizerIndexFinite(topLeft.x) &&
    optimizerIndexFinite(topLeft.y) &&
    optimizerIndexFinite(node.width) &&
    optimizerIndexFinite(node.height) &&
    optimizerIndexFinite(topLeft.x + node.width) &&
    optimizerIndexFinite(topLeft.y + node.height)
  );
}

/** Go's `(*sizedOptimizer).rebuildSpatialIndex`. */
export function rebuildSpatialIndex(optim: SizedOptimizer, guard: OptimizationWorkGuard): void {
  optim.spatialIndex.rebuild(optim.g, guard);
}

/** Go's `(*sizedOptimizer).indexedIsOccupied`: the occupant of `point`, or `undefined`. */
export function indexedIsOccupied(
  optim: SizedOptimizer,
  point: Point,
  guard: OptimizationWorkGuard
): Node | undefined {
  return optim.spatialIndex.isOccupied(optim.g, point, guard);
}

/** Go's `(*sizedOptimizer).indexedDoesOverlap`. */
export function indexedDoesOverlap(
  optim: SizedOptimizer,
  node: Node,
  point: Point | undefined,
  exceptions: readonly Node[] | undefined,
  guard: OptimizationWorkGuard
): boolean {
  return optim.spatialIndex.doesOverlap(node, point, exceptions, guard);
}

/**
 * Part of Go's `(*optimizerSpatialIndex).doesOverlap`: the checks of its inputs, which return
 * Go's errors for a node without a graph, a missing point, or too many nodes.
 */
function checkOverlapInputs(
  node: Node,
  point: Point | undefined,
  exceptions: readonly Node[] | undefined,
  guard: OptimizationWorkGuard
): { graph: Graph; point: Point } {
  const graph = node.graph;
  if (graph === undefined || point === undefined) {
    throw new Error(`TALA ${guard.location} overlap check requires a node, graph, and point`);
  }
  if (graph.nodes.length > MAX_ENGINE_NODES || (exceptions?.length ?? 0) > MAX_ENGINE_NODES) {
    throw new Error(`TALA ${guard.location} overlap inputs exceed node limit ${MAX_ENGINE_NODES}`);
  }
  return { graph, point };
}

/** Go's `(*sizedOptimizer).nodeMayMoveDescendants`: a container, cluster or sequence vessel. */
export function nodeMayMoveDescendants(optim: SizedOptimizer, node: Node | undefined): boolean {
  return (
    node !== undefined &&
    (isContainerNode(node) || isClusterVessel(node) || optim.g.sequences.get(node) !== undefined)
  );
}

/** Go's `(*sizedOptimizer).indexedCanMove`. */
export function indexedCanMove(
  optim: SizedOptimizer,
  node: Node,
  point: Point,
  guard: OptimizationWorkGuard
): boolean {
  if (node.graph === undefined) {
    throw new Error(`TALA ${guard.location} movement check requires a node, graph, and point`);
  }
  const topLeft = node.topLeft;
  if (topLeft === undefined) {
    // Go's nonNilEquals dereferences the node's position.
    throw new GoPanic(`TALA ${guard.location} movement check found an unpositioned node`);
  }
  if (nonNilEquals(topLeft, point)) return true;
  // A container, cluster or sequence vessel moves its descendants during candidate scoring, so
  // their indexed boxes go stale after the first trial point: keep the legacy scan for them.
  if (nodeMayMoveDescendants(optim, node)) return optimizerCanMove(node, point, true, guard);
  if (indexedIsOccupied(optim, point, guard) !== undefined) return false;
  return !indexedDoesOverlap(optim, node, point, undefined, guard);
}
