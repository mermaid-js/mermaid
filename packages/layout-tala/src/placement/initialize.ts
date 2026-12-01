// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/placement/initialize.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/placement/initialize.go (d2 411e9ce52): the
// sizeless phase's first positions, `initializeNodes` and `nodeCandidatePositions`.
// cspell:ignore sizeless Sizeless

import { newPoint } from '../geo/point.ts';
import type { Point } from '../geo/point.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import type { Node } from '../layoutgraph/node.ts';
import type { RunContext } from '../layoutgraph/run-context.ts';
import { MAX_ENGINE_WORK_UNITS, WorkGuard } from '../limits/work.ts';
import { nodeEdgeLength } from '../placementcost/index.ts';
import { graphFixedNodes, graphHasFixedNode } from '../layoutgraph/node-fit-placement.ts';
import { isMajorityTarget } from '../layoutgraph/node-placement-access.ts';
import { allReachableNodesContext } from '../layoutgraph/node-reachability.ts';
import { medianToNeighbors, occupied } from './metrics.ts';
import { newSizelessOptimizer } from './sizeless-optimizer.ts';
import type { SizelessOptimizer } from './sizeless-optimizer.ts';
import { COMPACTION_FACTOR } from './tuning.ts';
import { restoreNodePositions, snapshotNodePositionsContext } from './types.ts';
import { validate } from '../layoutgraph/topology-preflight.ts';

/** Go's `init` closure of `initializeNodes`: the free point nearest the node's neighbours. */
function initializeNode(ctx: RunContext, graph: Graph, node: Node): void {
  if (node.topLeft !== undefined) return;
  let leastDistance = Infinity;
  let leastDistancePoint: Point | undefined = node.topLeft;
  const sizeless = newSizelessOptimizer(ctx, graph, undefined);
  const candidates = nodeCandidatePositions(ctx, node, graph, sizeless);
  for (const p of candidates) {
    if (occupied(graph, p) !== undefined) continue;
    node.topLeft = p;
    let edgeLength: number;
    try {
      edgeLength = nodeEdgeLength(node, {
        edgeAbductions: undefined,
        includeNodeSizes: false,
        enforceMinimumGap: false,
        penalizeDirection: true,
      });
    } catch (error) {
      node.topLeft = undefined;
      throw error;
    }
    if (edgeLength < leastDistance) {
      leastDistance = edgeLength;
      leastDistancePoint = p;
    }
    node.topLeft = undefined;
  }
  node.topLeft = leastDistancePoint;
}

function initializeFromFixed(
  ctx: RunContext,
  graph: Graph,
  reachabilityGuard: WorkGuard,
  sizelessFactor: number
): void {
  const fixed = graphFixedNodes(graph) ?? [];
  const reach = { includeContainers: false, includeNears: true, traverseTrees: true };
  const nodes: Node[] = [];
  for (const fn of fixed) {
    const reachable = allReachableNodesContext(fn, reach, undefined, reachabilityGuard);
    nodes.push(...reachable);
    for (const n of reachable) n.topLeft = undefined;
  }
  for (const fn of fixed) {
    const fixedTopLeft = fn.fixedTopLeft as Point;
    fn.topLeft = newPoint(
      Math.ceil(fixedTopLeft.x / sizelessFactor),
      Math.ceil(fixedTopLeft.y / sizelessFactor)
    );
  }
  for (const n of nodes) initializeNode(ctx, graph, n);
}

function initializeFromFirst(ctx: RunContext, graph: Graph, reachabilityGuard: WorkGuard): void {
  const first = graph.nodes[0] as Node;
  const reach = { includeContainers: false, includeNears: true, traverseTrees: true };
  const bfsOrder = allReachableNodesContext(first, reach, undefined, reachabilityGuard);
  const rest = bfsOrder.slice(1);
  for (const n of rest) n.topLeft = undefined;
  first.topLeft = newPoint(graph.nodes.length, graph.nodes.length);
  for (const node of rest) initializeNode(ctx, graph, node);
}

/**
 * Go's `initializeNodes`: places the graph's nodes one by one, each at the free point of its
 * window with the shortest sizeless edge length, starting from the fixed nodes (or the first
 * node). Puts every position back if it throws.
 */
export function initializeNodes(ctx: RunContext, graph: Graph): void {
  validate('InitializeNodes', graph);
  if (graph.nodes.length === 0) return;
  const originalPositions = snapshotNodePositionsContext('InitializeNodes', graph.nodes);
  let complete = false;
  try {
    const reachabilityGuard = new WorkGuard(
      'InitializeNodesReachability',
      MAX_ENGINE_WORK_UNITS,
      ctx.renderBudget ?? graph.renderBudget
    );
    const sizelessFactor = graph.cellSize * COMPACTION_FACTOR;
    // The first subgraph has all the fixed node subgraphs (each may be disconnected).
    if (graphHasFixedNode(graph))
      initializeFromFixed(ctx, graph, reachabilityGuard, sizelessFactor);
    else initializeFromFirst(ctx, graph, reachabilityGuard);
    for (const node of graph.nodes) {
      if (node.topLeft === undefined) {
        throw new Error(`missed initializing node ${node.d2Id ?? String(node.id)}`);
      }
    }
    complete = true;
  } finally {
    if (!complete) restoreNodePositions(originalPositions);
  }
}

/**
 * Go's `nodeCandidatePositions`: the points of a square around the floor of the node's
 * neighbour median, two cells beyond the nearest free distance; bottom-right first for a node
 * that is mostly a target.
 */
export function nodeCandidatePositions(
  ctx: RunContext,
  node: Node,
  graph: Graph,
  opt: SizelessOptimizer
): Point[] {
  const [floatMedianX, floatMedianY] = medianToNeighbors(node, false, undefined);
  const medianX = Math.floor(floatMedianX);
  const medianY = Math.floor(floatMedianY);
  const d = opt.findClosestUnoccupiedDistance(ctx, node, newPoint(medianX, medianY));
  let topLeftX = medianX - d - 2;
  let topLeftY = medianY - d - 2;
  const bottomRightX = medianX + d + 2;
  const bottomRightY = medianY + d + 2;
  if (graphHasFixedNode(graph)) {
    topLeftX = Math.max(topLeftX, 0);
    topLeftY = Math.max(topLeftY, 0);
  }
  const positions: Point[] = [];
  if (isMajorityTarget(node)) {
    // A node that is mainly a target prefers the bottom right.
    for (let x = bottomRightX; x >= topLeftX; x--) {
      for (let y = bottomRightY; y >= topLeftY; y--) positions.push(newPoint(x, y));
    }
  } else {
    for (let x = topLeftX; x <= bottomRightX; x++) {
      for (let y = topLeftY; y <= bottomRightY; y++) positions.push(newPoint(x, y));
    }
  }
  return positions;
}
