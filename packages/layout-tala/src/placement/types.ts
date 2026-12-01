// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/placement/types.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/placement/types.go (d2 411e9ce52): the node
// position snapshots, `sortSliceExact` and the cell-size rounding helpers.

import { copyPoint } from '../geo/point.ts';
import type { Point } from '../geo/point.ts';
import { pow, round } from '../go-math/index.ts';
import { GoPanic } from '../go-runtime/panic.ts';
import type { Node } from '../layoutgraph/node.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import {
  MAX_ENGINE_NODES,
  MAX_ENGINE_WORK_UNITS,
  MAX_GRAPH_SIZE,
  WorkGuard,
} from '../limits/work.ts';
import { sortFunc } from '../xsort/xsort.ts';

/** Go's `maxCompactionCandidateCount`. */
export const MAX_COMPACTION_CANDIDATE_COUNT = MAX_GRAPH_SIZE + 3;

/** Go's `smallNodeSetScan`: up to this size, node sets are scanned lists. */
export const SMALL_NODE_SET_SCAN = 32;

/**
 * Go's `pointerSnapshot[geo.Point]`: a point object and the value it held. Go's zero snapshot
 * (a nil pointer) has `pointer` unset.
 */
export interface PointerSnapshot {
  pointer: Point | undefined;
  value: Point;
}

/** Go's `snapshotPointer`. */
export function snapshotPointer(pointer: Point | undefined): PointerSnapshot {
  if (pointer === undefined) return { pointer: undefined, value: { x: 0, y: 0 } };
  return { pointer, value: copyPoint(pointer) };
}

/** Go's `(pointerSnapshot).restore`: writes the value back into the same object. */
export function restorePointerSnapshot(snapshot: PointerSnapshot): Point | undefined {
  const pointer = snapshot.pointer;
  if (pointer === undefined) return undefined;
  pointer.x = snapshot.value.x;
  pointer.y = snapshot.value.y;
  return pointer;
}

/** Go's `nodePositionSnapshot`. */
export interface NodePositionSnapshot {
  node: Node;
  topLeft: PointerSnapshot;
}

/** Go's `restoreNodePositions`. */
export function restoreNodePositions(snapshots: readonly NodePositionSnapshot[]): void {
  for (const snapshot of snapshots)
    snapshot.node.topLeft = restorePointerSnapshot(snapshot.topLeft);
}

interface PendingNode {
  node: Node;
  graph: Graph | undefined;
}

/** Go's locals in `snapshotNodePositionsContext`. */
interface SnapshotWalk {
  location: string;
  guard: WorkGuard;
  seen: Set<Node>;
  snapshots: NodePositionSnapshot[];
  queue: PendingNode[];
}

/** Part of Go's `snapshotNodePositionsContext`: records `node` once and queues it. */
function enqueueSnapshot(
  walk: SnapshotWalk,
  node: Node | undefined,
  graph: Graph | undefined
): void {
  if (node === undefined || walk.seen.has(node)) return;
  if (walk.snapshots.length >= MAX_ENGINE_NODES) {
    throw new Error(`TALA ${walk.location} unique node count exceeds limit ${MAX_ENGINE_NODES}`);
  }
  walk.guard.step();
  walk.seen.add(node);
  walk.snapshots.push({ node, topLeft: snapshotPointer(node.topLeft) });
  walk.queue.push({ node, graph });
}

/** Part of Go's `snapshotNodePositionsContext`: queues what is inside `current.node`. */
function enqueueInside(walk: SnapshotWalk, current: PendingNode): void {
  const graph = current.graph;
  if (graph === undefined) return;
  const node = current.node;
  if (node.isContainer) {
    for (const child of graph.containers.get(node) ?? []) enqueueSnapshot(walk, child, graph);
  }
  if (node.isClusterVessel) {
    const cluster = graph.clusters.get(node);
    if (cluster !== undefined)
      for (const child of cluster.nodes) enqueueSnapshot(walk, child, graph);
  }
  const sequence = graph.sequences.get(node);
  if (sequence !== undefined)
    for (const child of sequence.nodes) enqueueSnapshot(walk, child, graph);
}

/**
 * Go's `snapshotNodePositionsContext`: the positions of `nodes` and of everything inside them
 * (container children, cluster members, sequence steps), each node once, breadth first. One
 * unit per node recorded. Go scans a short list before it builds a set; a set gives the same
 * answers.
 */
export function snapshotNodePositionsContext(
  location: string,
  nodes: readonly (Node | undefined)[]
): NodePositionSnapshot[] {
  const renderBudget = nodes.find((n) => n?.graph?.renderBudget !== undefined)?.graph?.renderBudget;
  const walk: SnapshotWalk = {
    location,
    guard: new WorkGuard(location, MAX_ENGINE_WORK_UNITS, renderBudget),
    seen: new Set<Node>(),
    snapshots: [],
    queue: [],
  };
  for (const node of nodes) if (node !== undefined) enqueueSnapshot(walk, node, node.graph);
  // The loop reaches the nodes it appends: an array's iterator reads its length each step.
  for (const current of walk.queue) enqueueInside(walk, current);
  return walk.snapshots;
}

/**
 * Go's `sortSliceExact` (routing has its own): `xsort.Func` with a comparison that is only ever -1 or 1, which sorts
 * as Go's `sort.Slice` with `less` does.
 */
export function placementSortSliceExact<T>(s: T[], less: (a: T, b: T) => boolean): void {
  sortFunc(s, (a, b) => (less(a, b) ? -1 : 1));
}

/** Go's `nonNilEquals` (routing has its own). */
export function placementNonNilEquals(
  first: Point | undefined,
  second: Point | undefined
): boolean {
  if (first === undefined || second === undefined) {
    throw new GoPanic('TALA nonNilEquals requires two points');
  }
  return first.x === second.x && first.y === second.y;
}

/** Go's `roundToPreviousCellSize`. */
export function roundToPreviousCellSize(value: number, cellSize: number): number {
  return Math.floor(value / cellSize) * cellSize;
}

/** Go's `roundToNearestCellSize`. */
export function roundToNearestCellSize(value: number, cellSize: number): number {
  return round(value / cellSize) * cellSize;
}

/** Go's `numPointsWithinManhattanDistance`. */
export function numPointsWithinManhattanDistance(distance: number): number {
  return Math.trunc(Math.ceil(pow(distance, 2) + pow(distance + 1, 2)));
}
