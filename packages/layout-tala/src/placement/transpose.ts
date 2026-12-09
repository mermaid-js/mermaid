// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/placement/transpose.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/placement/transpose.go (d2 411e9ce52):
// `transpose` (exported as `placementTranspose`: the engine's stage constant is `transpose`)
// and `rotateAround`. `TransposeAll` comes with #1472.

import { isDiagonal } from '../geo/orientation-methods.ts';
import { PRECISION, precisionCompare } from '../geo/precision.ts';
import { round } from '../go-math/index.ts';
import { GoPanic } from '../go-runtime/panic.ts';
import type { EdgeAbduction } from '../layoutgraph/cluster.ts';
import type { CandidateRejection } from '../layoutgraph/errors.ts';
import { isTreeSentinel } from '../layoutgraph/graph-placement.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { nodeFixedOrigin } from '../layoutgraph/node-fit.ts';
import {
  adjacent,
  center,
  isDescendantOf,
  nearestSharedAncestor,
  orientation,
} from '../layoutgraph/node-geometry.ts';
import { moveNodeAbsWithChildren } from '../layoutgraph/node-overlap.ts';
import { allReachableNodesContext } from '../layoutgraph/node-reachability.ts';
import { owningContainer } from '../layoutgraph/node.ts';
import type { Node } from '../layoutgraph/node.ts';
import type { RunContext } from '../layoutgraph/run-context.ts';
import {
  addOp,
  clearTransaction,
  commitTransaction,
  newRequestTransaction,
  releaseTransaction,
  rollbackTransaction,
} from '../layoutgraph/transaction.ts';
import { MAX_ENGINE_WORK_UNITS, WorkGuard } from '../limits/work.ts';
import { nodeEdgeLength, edgeLength } from '../placementcost/index.ts';
import { optimizeCluster } from './cluster-optimization.ts';
import { roundToNearestCellSize } from './types.ts';

type Reach = (start: Node, includeContainers: boolean, ignore: ReadonlySet<Node>) => Node[];

/** Go's ignore set: a nil ancestor is in Go's map too, and no walk meets it. */
function ignoreSet(...nodes: (Node | undefined)[]): Set<Node> {
  const set = new Set<Node>();
  for (const n of nodes) if (n !== undefined) set.add(n);
  return set;
}

/** The neighbour across the node's `index`-th edge. */
function neighbour(node: Node, index: number): Node {
  const edge = node.edges[index];
  if (edge === undefined) throw new GoPanic(`TALA node ${String(node.id)} has no edge ${index}`);
  return adjacent(node, edge);
}

/** The outermost ancestor of `node` (or itself) whose owning container is `ancestor`. */
function childOf(node: Node, ancestor: Node | undefined): Node {
  let curr = node;
  while (owningContainer(curr) !== ancestor) curr = owningContainer(curr) as Node;
  return curr;
}

/** The nodes that rotate around `pivot` when `node` turns about it (whole branch). */
function branchAround(
  reach: Reach,
  node: Node,
  ancestor: Node | undefined,
  pivot: Node
): Node[] | undefined {
  const nodes = reach(childOf(node, ancestor), false, ignoreSet(pivot));
  if (nodes.some((n) => isDescendantOf(pivot, n))) return undefined;
  return nodes;
}

interface TransposePlan {
  transposeNodes: Node[];
  centerNode: Node;
}

/** The plan of a node with one edge. */
function planOneEdge(
  reach: Reach,
  node: Node,
  edgeAbductions: readonly EdgeAbduction[] | undefined
): TransposePlan | undefined {
  const nodeA = neighbour(node, 0);
  if (isDescendantOf(nodeA, node) || isDescendantOf(node, nodeA)) return undefined;
  if (isDiagonal(orientation(node, nodeA))) return undefined;
  const ancestor = nearestSharedAncestor(node, nodeA);
  if (edgeAbductions !== undefined) return { transposeNodes: [node], centerNode: nodeA };
  const transposeNodes = branchAround(reach, node, ancestor, nodeA);
  if (transposeNodes === undefined) return undefined;
  return { transposeNodes, centerNode: nodeA };
}

/** The plan of a node with two edges: the side with fewer nodes turns around the other. */
function planTwoEdges(
  reach: Reach,
  node: Node,
  edgeAbductions: readonly EdgeAbduction[] | undefined
): TransposePlan | undefined {
  const nodeA = neighbour(node, 0);
  const nodeB = neighbour(node, 1);
  if (isDescendantOf(nodeA, node) || isDescendantOf(node, nodeA)) return undefined;
  if (isDescendantOf(nodeB, node) || isDescendantOf(node, nodeB)) return undefined;
  const ancestorA = nearestSharedAncestor(node, nodeA);
  const ancestorB = nearestSharedAncestor(node, nodeB);
  const connectedToA = reach(nodeA, true, ignoreSet(node, ancestorA));
  if (connectedToA.includes(nodeB)) return undefined;
  if (isDiagonal(orientation(node, nodeA)) || isDiagonal(orientation(node, nodeB)))
    return undefined;
  const reachableNodesA = reach(nodeA, false, ignoreSet(node, ancestorA));
  const reachableNodesB = reach(nodeB, false, ignoreSet(node, ancestorB));
  if (reachableNodesA.length >= reachableNodesB.length) {
    if (edgeAbductions !== undefined)
      return { transposeNodes: [...reachableNodesB, node], centerNode: nodeA };
    const transposeNodes = branchAround(reach, node, ancestorB, nodeA);
    if (transposeNodes === undefined) return undefined;
    return { transposeNodes, centerNode: nodeA };
  }
  if (edgeAbductions !== undefined)
    return { transposeNodes: [...reachableNodesA, node], centerNode: nodeB };
  const transposeNodes = branchAround(reach, node, ancestorA, nodeB);
  if (transposeNodes === undefined) return undefined;
  return { transposeNodes, centerNode: nodeB };
}

/** Whether the node may be transposed at all. */
function mayTranspose(
  graph: Graph,
  node: Node,
  edgeAbductions: readonly EdgeAbduction[] | undefined
): boolean {
  if (node.hierarchy !== undefined || graph.nodeToTree.has(node) || isTreeSentinel(graph, node)) {
    return false;
  }
  if (node.fixedTopLeft !== undefined) return false;
  for (const e of edgeAbductions ?? []) {
    if (e.originallyFrom === node || e.originallyTo === node) return false;
    if (e.currentFrom === node || e.currentTo === node) return false;
  }
  return node.edges.length === 2 || node.edges.length === 1;
}

const LENGTH_OPTIONS = {
  includeNodeSizes: true,
  enforceMinimumGap: false,
  penalizeDirection: true,
};

/** The length a transpose compares: the graph's, or around the node with abductions. */
function transposeLength(
  graph: Graph,
  node: Node,
  edgeAbductions: readonly EdgeAbduction[] | undefined
): number {
  if (edgeAbductions === undefined) {
    return edgeLength(graph, { ...LENGTH_OPTIONS, edgeAbductions: undefined });
  }
  const options = { ...LENGTH_OPTIONS, edgeAbductions };
  let sum = nodeEdgeLength(node, options);
  for (const e of node.edges) sum += nodeEdgeLength(adjacent(node, e), options);
  return sum;
}

/**
 * Go's `transpose`: turns a node with one or two edges, and the smaller side behind it, a
 * quarter, a half or three quarters around its neighbour, keeping the best turn that shortens
 * the edges. Reports whether it turned.
 *
 *     X                      X
 *     |                      |
 *     E -- A                 E -- A -- C -- B
 *     |    |      becomes    |
 *     D    C                 D
 *          |
 *          B
 */
export function placementTranspose(
  ctx: RunContext,
  graph: Graph,
  node: Node,
  edgeAbductions: readonly EdgeAbduction[] | undefined
): boolean {
  if (!mayTranspose(graph, node, edgeAbductions)) return false;
  const reachabilityGuard = new WorkGuard(
    'TransposeReachability',
    MAX_ENGINE_WORK_UNITS,
    ctx.renderBudget ?? graph.renderBudget
  );
  const reach: Reach = (start, includeContainers, ignore) =>
    allReachableNodesContext(
      start,
      { includeContainers, includeNears: false, traverseTrees: true },
      ignore,
      reachabilityGuard
    );
  // The container itself may be the one that has to move.
  const plan =
    node.edges.length === 1
      ? planOneEdge(reach, node, edgeAbductions)
      : planTwoEdges(reach, node, edgeAbductions);
  if (plan === undefined) return false;
  for (const n of plan.transposeNodes) if (nodeFixedOrigin(n) !== undefined) return false;
  return tryRotations(ctx, graph, node, edgeAbductions, plan);
}

function tryRotations(
  ctx: RunContext,
  graph: Graph,
  node: Node,
  edgeAbductions: readonly EdgeAbduction[] | undefined,
  plan: TransposePlan
): boolean {
  let bestLength = transposeLength(graph, node, edgeAbductions);
  let bestRotations = -1;
  const txn = newRequestTransaction(graph, ctx, { affectContainers: true, stableStructure: true });
  try {
    // One operation serves every trial; `rotations` is set before each commit runs it.
    let rotations = 0;
    const rotate = (): CandidateRejection | undefined => {
      for (const n of plan.transposeNodes) {
        rotateAround(n, graph, plan.centerNode, rotations, edgeAbductions !== undefined);
        if (n.isClusterVessel) {
          const cluster = graph.clusters.get(n);
          if (cluster === undefined) throw new GoPanic('TALA cluster vessel has no cluster');
          const result = optimizeCluster(ctx, cluster, true);
          if (result.rejection !== undefined) return result.rejection;
        }
      }
      return undefined;
    };
    for (let i = 0; i < 3; i++) {
      rotations = i + 1;
      addOp(txn, rotate);
      if (commitTransaction(txn) === undefined) {
        let length: number;
        try {
          length = transposeLength(graph, node, edgeAbductions);
        } catch (error) {
          rollbackTransaction(txn);
          clearTransaction(txn);
          throw error;
        }
        if (precisionCompare(length, bestLength, PRECISION) < 0) {
          bestLength = length;
          bestRotations = i + 1;
        }
      }
      rollbackTransaction(txn);
      clearTransaction(txn);
    }
    if (bestRotations === -1) return false;
    rotations = bestRotations;
    addOp(txn, rotate);
    const rejection = commitTransaction(txn);
    if (rejection !== undefined) throw new Error(rejection);
    return true;
  } finally {
    releaseTransaction(txn);
  }
}

/** Go's `rotateAround`: turns `n` a quarter counterclockwise around `centerNode`, `times` times. */
export function rotateAround(
  n: Node,
  graph: Graph,
  centerNode: Node,
  times: number,
  roundToCell: boolean
): void {
  for (let i = 0; i < times; i++) {
    const nodeCenter = center(n);
    const c = centerNode.topLeft as { x: number; y: number };
    // Translate the node's centre to the origin, turn it, translate it back.
    const translatedX = nodeCenter.x - c.x - centerNode.width / 2;
    const translatedY = nodeCenter.y - c.y - centerNode.height / 2;
    const rotatedX = -translatedY;
    const rotatedY = translatedX;
    const newCenterX = rotatedX + c.x + centerNode.width / 2;
    const newCenterY = rotatedY + c.y + centerNode.height / 2;
    let newTopLeftX = round(newCenterX - n.width / 2);
    let newTopLeftY = round(newCenterY - n.height / 2);
    if (roundToCell) {
      const cell = Math.trunc(graph.cellSize);
      if (Math.trunc(newTopLeftX) % cell !== 0)
        newTopLeftX = roundToNearestCellSize(newTopLeftX, graph.cellSize);
      if (Math.trunc(newTopLeftY) % cell !== 0)
        newTopLeftY = roundToNearestCellSize(newTopLeftY, graph.cellSize);
    }
    moveNodeAbsWithChildren(n, newTopLeftX, newTopLeftY);
  }
}
