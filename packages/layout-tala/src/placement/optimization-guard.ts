// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/placement/optimization_guard.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/placement/optimization_guard.go (d2 411e9ce52):
// the optimizer's guarded checks and charges, `optimizerDoesOverlap` with `optimizerScanOverlap`
// and `optimizerDoesOverlapStepped`, `optimizerIsOccupied`, `optimizerCanMove`,
// `chargeOptimizerScoring` and `chargeOptimizerTranspose`, and the placement candidate caps. The
// rest of the Go file is in `optimization-guard-*.ts` and is exported from here.

import type { Point } from '../geo/point.ts';
import type { EdgeAbduction } from '../layoutgraph/cluster.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { deltaTo, deltaToCounted } from '../layoutgraph/node-overlap.ts';
import type { Node } from '../layoutgraph/node.ts';
import type { OptimizationWorkGuard } from '../limits/optimization.ts';
import { MAX_ENGINE_EDGES, MAX_ENGINE_NODES } from '../limits/work.ts';
import { checkedGuardedGraph } from './optimization-guard-ancestry.ts';
import { chargeOrReplay } from './optimizer-work.ts';
import { placementNonNilEquals } from './types.ts';

export {
  hasEdgeOrUsableNear,
  optimizerFixedOrigin,
  optimizerIsDescendantOf,
} from './optimization-guard-ancestry.ts';
export { optimizerMedian, optimizerMedianToNeighborsInto } from './optimization-guard-median.ts';
export {
  captureOptimizerNodePositions,
  optimizerDescendants,
  optimizerLeaf,
  optimizerMoveNodeAbs,
  optimizerSwapPositions,
  withOptimizerLeavesSwapped,
} from './optimization-guard-moves.ts';
export {
  captureOptimizerMutationStateInto,
  OptimizerMutationSnapshot,
} from './optimization-guard-snapshot.ts';

/**
 * Go's `maxOptimizerPlacementCandidates`: a cap on the placement candidates one search keeps,
 * independent of the work limit, so that memory stays bounded.
 */
export const MAX_OPTIMIZER_PLACEMENT_CANDIDATES = 1_000_000;

const MAX_SAFE_DELTA = 500;

/** Whether `other`'s box is farther from `node` placed at `point` than any delta can reach. */
function beyondSafeDelta(node: Node, point: Point, other: Node, otherTopLeft: Point): boolean {
  return (
    point.x > otherTopLeft.x + other.width + MAX_SAFE_DELTA ||
    point.x + node.width + MAX_SAFE_DELTA < otherTopLeft.x ||
    point.y > otherTopLeft.y + other.height + MAX_SAFE_DELTA ||
    point.y + node.height + MAX_SAFE_DELTA < otherTopLeft.y
  );
}

/** Whether `node` placed at `point` overlaps `other`'s box grown by `delta`. */
export function overlapsWithDelta(
  node: Node,
  point: Point,
  other: Node,
  otherTopLeft: Point,
  delta: number
): boolean {
  const right = point.x + node.width;
  const bottom = point.y + node.height;
  return (
    point.x < otherTopLeft.x + other.width + delta &&
    right + delta > otherTopLeft.x &&
    point.y < otherTopLeft.y + other.height + delta &&
    bottom + delta > otherTopLeft.y
  );
}

/**
 * Go's `optimizerDoesOverlap`: whether `node` placed at `point` overlaps another graph node
 * (not one of `exceptions`) with spacing. The scan counts its units and charges them at once;
 * when the guard rejects them, the stepped scan runs from the same state.
 */
export function optimizerDoesOverlap(
  node: Node | undefined,
  point: Point | undefined,
  exceptions: readonly Node[] | undefined,
  guard: OptimizationWorkGuard
): boolean {
  if (node?.graph === undefined || point === undefined) {
    throw new Error(`TALA ${guard.location} overlap check requires a node, graph, and point`);
  }
  if (node.graph.nodes.length > MAX_ENGINE_NODES || (exceptions?.length ?? 0) > MAX_ENGINE_NODES) {
    throw new Error(`TALA ${guard.location} overlap inputs exceed node limit ${MAX_ENGINE_NODES}`);
  }
  const { overlaps, units } = optimizerScanOverlap(node, point, exceptions);
  let replayedOverlap = false;
  const replayed = chargeOrReplay(guard, units, () => {
    replayedOverlap = optimizerDoesOverlapStepped(node, point, exceptions, guard);
  });
  return replayed ? replayedOverlap : overlaps;
}

/**
 * Go's `optimizerScanOverlap`: `optimizerDoesOverlapStepped` without the guard, with the units the
 * stepped scan charges. Go's incomplete case (a nil graph node, a failing `DeltaToCounted`)
 * cannot happen in the port.
 */
export function optimizerScanOverlap(
  node: Node,
  point: Point,
  exceptions: readonly Node[] | undefined
): { overlaps: boolean; units: number } {
  let units = 0;
  for (const otherNode of (node.graph as Graph).nodes) {
    units++;
    if (otherNode === node) continue;
    const exceptionAt = (exceptions ?? []).indexOf(otherNode);
    units += exceptionAt === -1 ? (exceptions?.length ?? 0) : exceptionAt + 1;
    const otherTopLeft = otherNode.topLeft;
    if (exceptionAt !== -1 || otherTopLeft === undefined) continue;
    if (beyondSafeDelta(node, point, otherNode, otherTopLeft)) continue;
    const counted = deltaToCounted(node, otherNode, point);
    units += node.edges.length;
    if (overlapsWithDelta(node, point, otherNode, otherTopLeft, counted.delta)) {
      return { overlaps: true, units };
    }
  }
  return { overlaps: false, units };
}

/**
 * Part of Go's `optimizerDoesOverlapStepped`: whether `otherNode` is one of `exceptions`, one
 * step per exception compared.
 */
function isExceptionStepped(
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

/** Go's `optimizerDoesOverlapStepped`: the reference scan, charging the guard as it goes. */
export function optimizerDoesOverlapStepped(
  node: Node,
  point: Point,
  exceptions: readonly Node[] | undefined,
  guard: OptimizationWorkGuard
): boolean {
  for (const otherNode of (node.graph as Graph).nodes) {
    guard.step();
    if (otherNode === node) continue;
    const excluded = isExceptionStepped(otherNode, exceptions, guard);
    const otherTopLeft = otherNode.topLeft;
    if (excluded || otherTopLeft === undefined) continue;
    if (beyondSafeDelta(node, point, otherNode, otherTopLeft)) continue;
    guard.add(node.edges.length);
    const delta = deltaTo(node, otherNode, point);
    if (overlapsWithDelta(node, point, otherNode, otherTopLeft, delta)) return true;
  }
  return false;
}

/**
 * Go's `optimizerIsOccupied`: the first graph node whose top-left is at `point`, or `undefined`
 * (Go's second result is whether there is one).
 */
export function optimizerIsOccupied(
  g: Graph | undefined,
  point: Point | undefined,
  guard: OptimizationWorkGuard
): Node | undefined {
  if (point === undefined) {
    throw new Error(`TALA ${guard.location} occupancy check requires a graph and point`);
  }
  const graph = checkedGuardedGraph(
    g,
    guard,
    'occupancy',
    'occupancy check requires a graph and point'
  );
  for (const node of graph.nodes) {
    guard.step();
    if (node.topLeft !== undefined && placementNonNilEquals(node.topLeft, point)) return node;
  }
  return undefined;
}

/**
 * Go's `optimizerCanMove`: whether `node` may move to `point`: its own position, or one no node's
 * top-left is at and (with sizes) where it overlaps nothing.
 */
export function optimizerCanMove(
  node: Node | undefined,
  point: Point | undefined,
  includeSizes: boolean,
  guard: OptimizationWorkGuard
): boolean {
  if (node?.graph === undefined || point === undefined) {
    throw new Error(`TALA ${guard.location} movement check requires a node, graph, and point`);
  }
  if (node.topLeft !== undefined && placementNonNilEquals(node.topLeft, point)) return true;
  const occupied = optimizerIsOccupied(node.graph, point, guard) !== undefined;
  if (occupied || !includeSizes) return !occupied;
  return !optimizerDoesOverlap(node, point, undefined, guard);
}

/**
 * Go's `chargeOptimizerScoring`: a bound on the work of scoring `node` (its edges times the graph's
 * nodes and abductions, plus its edges again with symmetry).
 */
export function chargeOptimizerScoring(
  node: Node | undefined,
  edgeAbductions: readonly EdgeAbduction[] | undefined,
  includeSymmetry: boolean,
  guard: OptimizationWorkGuard
): void {
  if (node?.graph === undefined) {
    throw new Error(`TALA ${guard.location} scoring requires a node with a graph`);
  }
  const edges = node.edges.length + 1;
  let searchSpace = node.graph.nodes.length + (edgeAbductions?.length ?? 0) + 1;
  // Go checks the sum for uint64 overflow; these counts are far below 2^53.
  if (includeSymmetry) searchSpace += edges;
  guard.addProduct(edges, searchSpace);
}

/**
 * Go's `chargeOptimizerTranspose`: a bound on the work of one transpose of `node` (reachability,
 * rotations and their scoring), one step when the transpose returns at once.
 */
export function chargeOptimizerTranspose(
  g: Graph | undefined,
  node: Node | undefined,
  edgeAbductions: readonly EdgeAbduction[] | undefined,
  guard: OptimizationWorkGuard
): void {
  if (g === undefined || node?.graph === undefined) {
    throw new Error(`TALA ${guard.location} transpose requires a node with a graph`);
  }
  const abductionCount = edgeAbductions?.length ?? 0;
  if (
    g.nodes.length > MAX_ENGINE_NODES ||
    g.edges.length > MAX_ENGINE_EDGES ||
    abductionCount > MAX_ENGINE_EDGES
  ) {
    throw new Error(`TALA ${guard.location} transpose inputs exceed engine limits`);
  }
  for (let i = 0; i < abductionCount; i++) guard.step();
  if (
    node.hierarchy !== undefined ||
    node.fixedTopLeft !== undefined ||
    node.edges.length < 1 ||
    node.edges.length > 2 ||
    g.nodeToTree.has(node) ||
    g.trees.has(node)
  ) {
    guard.step();
    return;
  }
  const nodes = g.nodes.length + 1;
  const edges = g.edges.length + 1;
  const abductions = abductionCount + 1;
  // Reachability runs several times while a rotation side is chosen.
  for (let i = 0; i < 6; i++) guard.add(nodes + edges + abductions);
  // At most four trial rotations and one committed rotation are scored.
  for (let i = 0; i < 5; i++) {
    if (edgeAbductions === undefined) {
      guard.addProduct(nodes, edges);
      guard.addProduct(edges, edges);
    } else {
      guard.addProduct(node.edges.length + 1, nodes + abductions);
    }
  }
  // Rotating containers can translate descendants for each trial.
  for (let i = 0; i < 4; i++) guard.addProduct(nodes, nodes);
}
