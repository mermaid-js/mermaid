// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/grouping/join.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/grouping/join.go (d2 411e9ce52): the position
// journal, `joinMedian`, `joinContainerFixedOrigin` and `JoinDistancedClusters`.

import { Orientation } from '../geo/orientation.ts';
import { newPoint } from '../geo/point.ts';
import type { Point } from '../geo/point.ts';
import { euclideanDistance } from '../geo/route.ts';
import { GoPanic } from '../go-runtime/panic.ts';
import { InvariantError } from '../invariant/errors.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { appendDescendantNodesGuarded } from '../layoutgraph/graph-walk.ts';
import { nodeFixedOrigin } from '../layoutgraph/node-fit.ts';
import { isContainerNode } from '../layoutgraph/node-geometry.ts';
import { moveNodeWithChildren, translate } from '../layoutgraph/node-overlap.ts';
import { owningContainer } from '../layoutgraph/node.ts';
import type { Node } from '../layoutgraph/node.ts';
import { getMedian, getOrientation } from '../geo/point-median.ts';
import { wouldOverlapWithWorkGuard } from '../layoutgraph/graph-placement.ts';
import {
  graphFixedNodes,
  nodesBoundingBoxWithWorkGuard,
  nodesCenterWithWorkGuard,
} from '../layoutgraph/node-fit-placement.ts';
import { nodesDistanceClustersWithWorkGuard } from '../layoutgraph/nodes-clusters.ts';
import type { RunContext } from '../layoutgraph/run-context.ts';
import type { WorkGuard } from '../limits/work.ts';

/** Go's `joinNodePositionSnapshot`. */
interface JoinNodePositionSnapshot {
  node: Node;
  pointer: Point | undefined;
  value: Point;
}

/**
 * Go's `joinPositionJournal`. It keeps capture order because separate nodes may share a
 * top-left point and first reach the journal after different movements.
 */
class JoinPositionJournal {
  private readonly captured = new Set<Node>();
  private readonly snapshots: JoinNodePositionSnapshot[] = [];

  /** Go's `capture`: records the node's point the first time it is seen. */
  capture(node: Node | undefined): boolean {
    if (node === undefined) return false;
    if (this.captured.has(node)) return false;
    this.captured.add(node);
    const pointer = node.topLeft;
    const value = pointer === undefined ? { x: 0, y: 0 } : { x: pointer.x, y: pointer.y };
    this.snapshots.push({ node, pointer, value });
    return true;
  }

  /** Go's `moveWithChildren`: journals, then moves the node and its descendants. */
  moveWithChildren(node: Node, dx: number, dy: number, guard: WorkGuard): void {
    if (dx === 0 && dy === 0) return;
    const firstCapture = this.capture(node);
    const graph = node.graph;
    if (graph === undefined) {
      guard.step();
      // Go keeps the old malformed-node failure after journaling the root.
      moveNodeWithChildren(node, dx, dy);
      return;
    }
    let hasDescendants = isContainerNode(node) && (graph.containers.get(node) ?? []).length > 0;
    if (node.isClusterVessel) {
      const cluster = graph.clusters.get(node);
      hasDescendants = hasDescendants || (cluster !== undefined && cluster.nodes.length > 0);
    }
    const sequence = graph.sequences.get(node);
    hasDescendants = hasDescendants || (sequence !== undefined && sequence.nodes.length > 0);
    const descendants = hasDescendants
      ? appendDescendantNodesGuarded(graph, [], node, true, guard)
      : [];
    if (firstCapture) {
      for (const descendant of descendants) this.capture(descendant);
    }
    // Reject the whole translation before changing any shared point. The guarded descendant
    // walk above charges the hierarchy discovery on its own.
    guard.add(1 + descendants.length);
    translate(node, dx, dy);
    for (const descendant of descendants) translate(descendant, dx, dy);
  }

  /**
   * Go's `restore`. Reverse capture order takes shared points through every intermediate
   * value before returning them to their original value.
   */
  restore(): void {
    for (let index = this.snapshots.length - 1; index >= 0; index--) {
      const snapshot = this.snapshots[index] as JoinNodePositionSnapshot;
      snapshot.node.topLeft = snapshot.pointer;
      if (snapshot.pointer !== undefined) {
        snapshot.pointer.x = snapshot.value.x;
        snapshot.pointer.y = snapshot.value.y;
      }
    }
  }
}

/** Go's `joinMedian`: the median of the points, with the sort's work charged first. */
function joinMedian(points: Point[], guard: WorkGuard): Point {
  guard.add(2 * points.length);
  for (let width = 1; width < points.length; width *= 2) {
    guard.add(2 * points.length);
    if (width > Math.trunc(points.length / 2)) break;
  }
  return getMedian(points);
}

/** Go's `joinContainerFixedOrigin`: the fixed origin of the first pinned node in `container`. */
function joinContainerFixedOrigin(
  graph: Graph,
  container: Node | undefined,
  guard: WorkGuard
): Point | undefined {
  for (const node of graph.nodes) {
    guard.step();
    if (owningContainer(node) !== container) continue;
    const origin = nodeFixedOrigin(node);
    if (origin !== undefined) return origin;
  }
  return undefined;
}

/** What `inchTowardsTarget` reads: Go's closure variables. */
interface JoinState {
  graph: Graph;
  target: Point;
  positions: JoinPositionJournal;
  guard: WorkGuard;
}

/** The unit steps towards the target, or `undefined` when Go's closure returns early. */
function stepTowards(
  state: JoinState,
  cluster: Node[]
): { deltaX: number; deltaY: number } | undefined {
  const bounds = nodesBoundingBoxWithWorkGuard(cluster, state.guard);
  if (bounds === undefined) throw new GoPanic('TALA JoinDistancedClusters found an unplaced node');
  const { tl: topLeft, br: bottomRight } = bounds;
  const center = newPoint(
    topLeft.x + (bottomRight.x - topLeft.x) / 2,
    topLeft.y + (bottomRight.y - topLeft.y) / 2
  );
  const target = state.target;
  const distance = euclideanDistance(center.x, center.y, target.x, target.y);
  const length = Math.max(bottomRight.x - topLeft.x, bottomRight.y - topLeft.y);
  if (distance < length / 2) return undefined;
  let deltaX = 0;
  let deltaY = 0;
  const o = getOrientation(center, target);
  if (o === Orientation.NONE) throw new InvariantError('No orientation');
  if (o === Orientation.Top || o === Orientation.TopLeft || o === Orientation.TopRight) deltaY = 1;
  if (o === Orientation.Bottom || o === Orientation.BottomLeft || o === Orientation.BottomRight) {
    deltaY = -1;
  }
  if (o === Orientation.Left || o === Orientation.BottomLeft || o === Orientation.TopLeft)
    deltaX = 1;
  if (o === Orientation.Right || o === Orientation.TopRight || o === Orientation.BottomRight) {
    deltaX = -1;
  }
  if (deltaX === 0 && deltaY === 0) return undefined;
  return { deltaX: deltaX * state.graph.cellSize, deltaY: deltaY * state.graph.cellSize };
}

/** Moves every node of the cluster, and moves it back when one move overlaps. */
function moveCluster(state: JoinState, cluster: Node[], dx: number, dy: number): void {
  for (const node of cluster) state.positions.moveWithChildren(node, dx, dy, state.guard);
}

/**
 * The fallback moves along one axis (`dx` or `dy` is 0): Go's two copies of one loop. The
 * coordinate that does not move is read as it is, without adding 0.
 */
function shiftAlongOneAxis(
  state: JoinState,
  cluster: Node[],
  fixedOrigin: Point | undefined,
  dx: number,
  dy: number
): boolean {
  let hasOverlap = false;
  for (const node of cluster) {
    const topLeft = node.topLeft as Point;
    const x = dx === 0 ? topLeft.x : topLeft.x + dx;
    const y = dy === 0 ? topLeft.y : topLeft.y + dy;
    let overlaps = fixedOrigin !== undefined && (x < fixedOrigin.x || y < fixedOrigin.y);
    if (!overlaps) {
      overlaps = wouldOverlapWithWorkGuard(
        state.graph,
        node,
        newPoint(x, y),
        cluster,
        undefined,
        state.guard
      );
    }
    if (overlaps) hasOverlap = true;
    state.positions.moveWithChildren(node, dx, dy, state.guard);
  }
  if (hasOverlap) moveCluster(state, cluster, -dx, -dy);
  return hasOverlap;
}

/** Which checks of Go's diagonal move found an overlap. */
interface DiagonalOverlap {
  any: boolean;
  x: boolean;
  y: boolean;
}

/** Part of Go's `inchTowardsTarget`: the overlap checks for one node of the diagonal move. */
function checkDiagonalNode(
  state: JoinState,
  cluster: Node[],
  fixedOrigin: Point | undefined,
  node: Node,
  to: Point,
  flags: DiagonalOverlap
): void {
  if (flags.any) return;
  if (fixedOrigin !== undefined) {
    if (to.x < fixedOrigin.x) [flags.x, flags.any] = [true, true];
    if (to.y < fixedOrigin.y) [flags.y, flags.any] = [true, true];
  }
  if (flags.any) return;
  flags.any = wouldOverlapWithWorkGuard(state.graph, node, to, cluster, undefined, state.guard);
}

/** Part of Go's `inchTowardsTarget`: the first move, by both deltas, moved back on overlap. */
function moveDiagonally(
  state: JoinState,
  cluster: Node[],
  fixedOrigin: Point | undefined,
  deltaX: number,
  deltaY: number
): DiagonalOverlap {
  const flags: DiagonalOverlap = { any: false, x: false, y: false };
  for (const node of cluster) {
    const topLeft = node.topLeft as Point;
    const x = topLeft.x + deltaX;
    const y = topLeft.y + deltaY;
    if (!flags.any) checkDiagonalNode(state, cluster, fixedOrigin, node, newPoint(x, y), flags);
    state.positions.moveWithChildren(node, deltaX, deltaY, state.guard);
  }
  if (flags.any) moveCluster(state, cluster, -deltaX, -deltaY);
  return flags;
}

/** Go's `inchTowardsTarget` closure: one cell towards the target, if nothing overlaps. */
function inchTowardsTarget(
  state: JoinState,
  cluster: Node[],
  fixedOrigin: Point | undefined
): boolean {
  const step = stepTowards(state, cluster);
  if (step === undefined) return false;
  const { deltaX, deltaY } = step;
  const flags = moveDiagonally(state, cluster, fixedOrigin, deltaX, deltaY);
  let hasOverlap = flags.any;
  if (deltaX === 0 || deltaY === 0) return !hasOverlap;
  if (flags.x && !flags.y) {
    hasOverlap = shiftAlongOneAxis(state, cluster, fixedOrigin, 0, deltaY);
  } else if (!flags.x && flags.y) {
    hasOverlap = shiftAlongOneAxis(state, cluster, fixedOrigin, deltaX, 0);
  }
  return !hasOverlap;
}

/**
 * Go's `JoinDistancedClusters` before its journal: the checks that end it early. Returns
 * whether there is anything to join.
 *
 * Go charges the run's transaction guard when its context carries one (`sharedGuard`) and
 * else a fresh guard with `MaxTransactionWorkUnits`, charged the same preflight work. A
 * `RunContext` always carries the run's guard, so the port takes the shared path.
 */
function joinPreflight(graph: Graph, fixedNodes: readonly Node[], guard: WorkGuard): boolean {
  guard.add(graph.nodes.length);
  if (graph.nodes.length - fixedNodes.length <= 1) return false;
  if (graph.edges.length === 0) {
    guard.add(graph.nodes.length);
    return graph.nodes.some((node) => node.edges.length > 0 || node.nears.size > 0);
  }
  return true;
}

/** The point the clusters move towards: the fixed nodes' centre, else the clusters' median. */
function joinTarget(clusters: Node[][], fixedNodes: Node[], guard: WorkGuard): Point {
  if (fixedNodes.length > 0) return nodesCenterWithWorkGuard(fixedNodes, guard);
  const centers: Point[] = [];
  for (const cluster of clusters) centers.push(nodesCenterWithWorkGuard(cluster, guard));
  return joinMedian(centers, guard);
}

/**
 * Go's `grouping.JoinDistancedClusters`: pulls the placement islands that are not connected
 * towards their common centre, a cell at a time, without making an overlap. On a failure
 * every node is back where it was.
 */
export function joinDistancedClusters(ctx: RunContext, graph: Graph): void {
  const guard = ctx.transactionWork;
  const fixedNodes = graphFixedNodes(graph) ?? [];
  if (!joinPreflight(graph, fixedNodes, guard)) return;
  const positions = new JoinPositionJournal();
  let complete = false;
  try {
    const clusters = nodesDistanceClustersWithWorkGuard(graph.nodes, 3 * graph.cellSize, guard);
    if (clusters !== undefined) {
      const target = joinTarget(clusters, fixedNodes, guard);
      const state: JoinState = { graph, target, positions, guard };
      joinLoop(state, clusters, fixedNodes);
    }
    complete = true;
  } finally {
    if (!complete) positions.restore();
  }
}

/** Go's `for range 1000` loop of `JoinDistancedClusters`. */
function joinLoop(state: JoinState, clusters: Node[][], fixedNodes: readonly Node[]): void {
  for (let i = 0; i < 1000; i++) {
    state.guard.add(1 + clusters.length);
    let moved = false;
    for (const cluster of clusters) {
      let fixedOrigin: Point | undefined;
      if (fixedNodes.length > 0) {
        fixedOrigin = joinContainerFixedOrigin(
          state.graph,
          owningContainer(cluster[0] as Node),
          state.guard
        );
      }
      if (inchTowardsTarget(state, cluster, fixedOrigin)) moved = true;
    }
    if (!moved) break;
  }
}
