// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/placement/node_placement.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/placement/node_placement.go (d2 411e9ce52):
// phase 1 of node placement, `placeNodes`, its validation `validatePlacedNodes` and
// `PlaceChildrenOrder`. The orthogonal placement of one level is in node-placement-orthogonal.ts.

import type { Box } from '../geo/box.ts';
import { copyPoint, newPoint } from '../geo/point.ts';
import { GoPanic } from '../go-runtime/panic.ts';
import { InvariantError } from '../invariant/errors.ts';
import { resizeCluster, UNMETERED_GROUP_GEOMETRY } from '../layoutgraph/cluster-geometry.ts';
import type { EdgeAbduction } from '../layoutgraph/cluster.ts';
import { CONTAINER_PADDING } from '../layoutgraph/geometry-gaps.ts';
import { computeCellSize } from '../layoutgraph/graph-cell-size.ts';
import { copyEntitiesFrom, syncNestedGeometry } from '../layoutgraph/graph-placement.ts';
import { addNodeUnchecked, newGraph } from '../layoutgraph/graph.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import {
  graphAddEdge,
  abductEdges,
  applyEdgeAbductions,
  restoreEdgeAbductions,
} from '../layoutgraph/layout-abductions.ts';
import { containerPadding } from '../layoutgraph/node-fit.ts';
import {
  fitToGraph,
  nodesFixedNodes,
  setGraphReference,
} from '../layoutgraph/node-fit-placement.ts';
import { nodeDebugId } from '../layoutgraph/node-placement-access.ts';
import { nodeEntityId } from '../layoutgraph/node.ts';
import type { Node } from '../layoutgraph/node.ts';
import { detachPlacementNears } from '../layoutgraph/nodes-nears.ts';
import type { RunContext } from '../layoutgraph/run-context.ts';
import {
  restoreNodeGraphOwnershipJournal,
  splitSubgraphsTracked,
} from '../layoutgraph/subgraph-split.ts';
import { GoRand } from '../go-rand/index.ts';
import { updateOffsets } from '../loops/loops.ts';
import { combineSubgraphs } from '../packing/combine.ts';
import { assignHerds } from '../proximity/herding.ts';
import { assignNears } from '../proximity/nears.ts';
import { treesPlace } from '../trees/layout.ts';
import { descendants } from '../trees/traversal.ts';
import { optimizeCluster } from './cluster-optimization.ts';
import { orientSourceInterior } from './container-orientation.ts';
import { direct } from './direct.ts';
import { placeNodesOrthogonally } from './node-placement-orthogonal.ts';

/** What every level of one `placeNodes` call shares. */
interface Level {
  ctx: RunContext;
  g: Graph;
  root: Node | undefined;
  randomSeed: bigint | number;
  prevEdgeAbductions: readonly EdgeAbduction[] | undefined;
  edgeAbductions: EdgeAbduction[];
  ancestorObstacles: readonly Box[];
}

/** A graph of one node: at its pin or the origin, with its trees and mirrors. */
function placeSingleNode(ctx: RunContext, g: Graph, root: Node | undefined): void {
  const node = g.nodes[0] as Node;
  node.topLeft = node.fixedTopLeft !== undefined ? copyPoint(node.fixedTopLeft) : newPoint(0, 0);
  syncNestedGeometry(g);
  // Trees may need to be reconnected to this node.
  treesPlace(ctx, g, root);
  direct(ctx, g, g.nodes, root, {});
}

/**
 * The fixed children of `root` as boxes: obstacles that each child's own layout tries to
 * avoid (their final sizes are not known yet).
 */
function fixedObstaclesOf(g: Graph, root: Node | undefined): Box[] {
  const fixedObstacles: Box[] = [];
  for (const n of nodesFixedNodes(g.containers.get(root) ?? []) ?? []) {
    const topLeft = n.fixedTopLeft;
    if (topLeft === undefined) continue;
    fixedObstacles.push({ topLeft: copyPoint(topLeft), width: n.width, height: n.height });
  }
  return fixedObstacles;
}

/**
 * Makes the ancestor obstacles relative to a pinned `root` for this level; returns the undo,
 * or `undefined` when nothing moved.
 */
function shiftAncestorObstacles(
  root: Node | undefined,
  ancestorObstacles: readonly Box[]
): (() => void) | undefined {
  if (root?.fixedTopLeft === undefined || ancestorObstacles.length <= 1) return undefined;
  const dx = -root.fixedTopLeft.x - CONTAINER_PADDING;
  const dy = -root.fixedTopLeft.y - CONTAINER_PADDING;
  if (dx === 0 && dy === 0) return undefined;
  const shift = (sx: number, sy: number): void => {
    for (const b of ancestorObstacles) {
      if (b.topLeft === undefined) throw new GoPanic('TALA obstacle has no position');
      b.topLeft.x += sx;
      b.topLeft.y += sy;
    }
  };
  shift(dx, dy);
  return () => shift(-dx, -dy);
}

/** Part of Go's `placeNodes`: places the cluster's members that are containers. */
function placeClusterContainers(
  level: Level,
  vessel: Node,
  childrenGraph: Graph,
  fixedObstacles: Box[]
): void {
  const { ctx, g, randomSeed, edgeAbductions } = level;
  const cluster = g.clusters.get(vessel);
  if (cluster === undefined) throw new GoPanic('TALA cluster vessel has no cluster');
  for (const n of cluster.nodes) {
    if (!n.isContainer) continue;
    placeNodes(ctx, g, n, randomSeed, edgeAbductions, fixedObstacles);
    childrenGraph.containers = g.containers;
  }
}

/** Containers and cluster members that are containers are placed first, innermost first. */
function placeNestedChildren(level: Level, childrenGraph: Graph, fixedObstacles: Box[]): void {
  const { ctx, g, root, randomSeed, edgeAbductions } = level;
  for (const child of placeChildrenOrder(ctx, g.containers.get(root) ?? [], edgeAbductions)) {
    if (child.hierarchy !== undefined) continue;
    if (child.isContainer) {
      placeNodes(ctx, g, child, randomSeed, edgeAbductions, fixedObstacles);
      updateOffsets(child);
      // A descendant may have placed trees: share the containers again.
      childrenGraph.containers = g.containers;
    }
    if (child.isClusterVessel) placeClusterContainers(level, child, childrenGraph, fixedObstacles);
  }
}

/** Copies the tree nodes and edges trees placed in `subgraph` back to `g`. */
function restoreTreesTo(g: Graph, subgraph: Graph): void {
  for (const n of subgraph.nodes) {
    for (const treeRoot of g.trees.get(n) ?? []) {
      for (const tree of [...(descendants(treeRoot) ?? []), treeRoot]) {
        addNodeUnchecked(g, tree.node);
        if (tree.sentinelEdge === undefined) throw new GoPanic('TALA tree has no sentinel edge');
        graphAddEdge(g, tree.sentinelEdge);
      }
    }
  }
}

/** Places one connected subgraph of the level, its trees, and mirrors it. */
function placeSubgraph(level: Level, subgraph: Graph): void {
  const { ctx, g, root, randomSeed, edgeAbductions } = level;
  computeCellSize(subgraph);
  // Calls read the nodes' graph: point the nested nodes at the subgraph.
  setGraphReference(subgraph.nodes, subgraph);
  if ((subgraph.nodes[0] as Node).hierarchy === undefined) {
    const random = new GoRand(randomSeed);
    placeNodesOrthogonally(ctx, {
      root,
      subgraph,
      edgeAbductions,
      random,
      obstacles: level.ancestorObstacles,
      seed: randomSeed,
    });
    for (const n of subgraph.nodes) {
      if (!n.isClusterVessel) continue;
      const cluster = subgraph.clusters.get(n);
      if (cluster === undefined) throw new GoPanic('TALA cluster vessel has no cluster');
      const { rejection } = optimizeCluster(ctx, cluster, true);
      if (rejection !== undefined) throw new Error(rejection);
    }
  }
  treesPlace(ctx, subgraph, root);
  restoreTreesTo(g, subgraph);
  // Mirroring reads which container contents are reachable: the edges come back for it.
  restoreEdgeAbductions(subgraph, edgeAbductions);
  try {
    direct(ctx, subgraph, subgraph.nodes, root, {});
  } finally {
    applyEdgeAbductions(subgraph, edgeAbductions);
  }
  validatePlacedNodes(root, subgraph.nodes);
}

/** Fits the root to the placed level, and resizes the clusters it is a member of. */
function fitRoot(g: Graph, root: Node, combined: Graph): void {
  fitToGraph(root, combined, containerPadding(g, root, false));
  // Go walks the cluster map; a node is a member of one cluster at most.
  for (const c of g.clusters.values()) {
    if (c.nodes.includes(root)) resizeCluster(c, c.vessel, UNMETERED_GROUP_GEOMETRY);
  }
}

/** Splits the level, places each part, packs them and fits the root. */
function placeLevel(level: Level, childrenGraph: Graph): void {
  const { ctx, g, root, ancestorObstacles } = level;
  const prev = level.prevEdgeAbductions ?? [];
  assignNears(ctx, childrenGraph, root, prev);
  assignHerds(ctx, childrenGraph, root, prev);
  // Each local search uses one coordinate system; hints across containers and hierarchies are
  // evaluated when the parts are combined.
  const restoreNears = detachPlacementNears(childrenGraph.nodes);
  try {
    const { graphs: subgraphs, journal } = splitSubgraphsTracked(
      childrenGraph,
      { includeContainers: false, includeNears: true, traverseTrees: true },
      undefined
    );
    let splitCommitted = false;
    try {
      for (const subgraph of subgraphs) placeSubgraph(level, subgraph);
      restoreNears();
      const combined = combineSubgraphs(ctx, g, subgraphs, ancestorObstacles);
      orientSourceInterior(ctx, combined, root, ancestorObstacles);
      // The root takes the size of the placed level.
      if (root !== undefined) fitRoot(g, root, combined);
      restoreEdgeAbductions(g, level.edgeAbductions);
      setGraphReference(g.nodes, g);
      splitCommitted = true;
    } finally {
      // The split pointed every reachable node (near-only ones too) at a temporary graph.
      if (!splitCommitted) restoreNodeGraphOwnershipJournal(journal);
    }
  } finally {
    restoreNears();
  }
}

/**
 * Go's `placeNodes`, phase 1 of the algorithm: places the children of `root` (the top level
 * when unset), innermost containers first, each connected part on its own, then packs the
 * parts and fits `root` around them. Puts the abducted edges, the nodes' graphs and the
 * obstacles back if it throws.
 */
export function placeNodes(
  ctx: RunContext,
  g: Graph,
  root: Node | undefined,
  randomSeed: bigint | number,
  prevEdgeAbductions: readonly EdgeAbduction[] | undefined,
  ancestorObstacles: readonly Box[]
): void {
  if (g.nodes.length === 0) return;
  if (g.nodes.length === 1) {
    placeSingleNode(ctx, g, root);
    return;
  }
  // The graph of this call's placement: the direct children of `root`.
  const childrenGraph = newGraph();
  copyEntitiesFrom(childrenGraph, g);
  for (const child of g.containers.get(root) ?? []) addNodeUnchecked(childrenGraph, child);
  if (childrenGraph.nodes.length === 0) return;
  const fixedObstacles = fixedObstaclesOf(g, root);
  const restoreObstacles = shiftAncestorObstacles(root, ancestorObstacles);
  try {
    const edgeAbductions = abductEdges(g, root, childrenGraph);
    const level: Level = {
      ctx,
      g,
      root,
      randomSeed,
      prevEdgeAbductions,
      edgeAbductions,
      ancestorObstacles,
    };
    let abductionsRestored = false;
    try {
      placeNestedChildren(level, childrenGraph, fixedObstacles);
      placeLevel(level, childrenGraph);
      abductionsRestored = true;
    } finally {
      if (!abductionsRestored) {
        restoreEdgeAbductions(g, edgeAbductions);
        setGraphReference(g.nodes, g);
      }
    }
  } finally {
    restoreObstacles?.();
  }
}

/** Go's `validatePlacedNodes`: every node has a position. */
export function validatePlacedNodes(root: Node | undefined, nodes: readonly Node[]): void {
  for (const node of nodes) {
    if (node.topLeft === undefined) {
      throw new InvariantError(
        `node ${String(node.id)} was not placed under container ${String(nodeEntityId(root))}`
      );
    }
  }
}

/** The children and the children each one is joined to by an abducted edge. */
function childConnections(
  nodes: readonly (Node | undefined)[],
  edgeAbductions: readonly (EdgeAbduction | undefined)[] | undefined
): { expected: Set<Node>; connected: Map<Node, Set<Node>> } {
  const expected = new Set<Node>();
  const connected = new Map<Node, Set<Node>>();
  for (const node of nodes) {
    if (node === undefined) throw new InvariantError('container has a nil child');
    if (expected.has(node))
      throw new InvariantError(`container has duplicate child ${nodeDebugId(node)}`);
    expected.add(node);
    connected.set(node, new Set());
  }
  for (const edgeAbduction of edgeAbductions ?? []) {
    if (edgeAbduction === undefined)
      throw new InvariantError('child ordering has a nil edge abduction');
    const from = edgeAbduction.currentFrom;
    const to = edgeAbduction.currentTo;
    if (from !== undefined && to !== undefined && expected.has(from) && expected.has(to)) {
      connected.get(from)?.add(to);
      connected.get(to)?.add(from);
    }
  }
  return { expected, connected };
}

/** What `PlaceChildrenOrder` builds up: Go's locals. */
interface ChildOrdering {
  expected: Set<Node>;
  connected: Map<Node, Set<Node>>;
  edgeAbductions: readonly (EdgeAbduction | undefined)[] | undefined;
  ordered: Node[];
  orderedSet: Set<Node>;
}

/** Part of Go's `PlaceChildrenOrder`: its `appendNode`. */
function appendChild(o: ChildOrdering, node: Node): void {
  o.ordered.push(node);
  o.orderedSet.add(node);
  o.connected.delete(node);
}

/** Part of Go's `PlaceChildrenOrder`: the first unordered child with the fewest connections. */
function leastConnectedChild(o: ChildOrdering, nodes: readonly Node[]): Node {
  let leastDegree = nodes.length + 1;
  let start: Node | undefined;
  for (const node of nodes) {
    const adjacentNodes = o.connected.get(node);
    if (adjacentNodes !== undefined && adjacentNodes.size < leastDegree) {
      leastDegree = adjacentNodes.size;
      start = node;
    }
  }
  if (start === undefined) throw new InvariantError('could not order all container children');
  return start;
}

/** Part of Go's `PlaceChildrenOrder`: queues the children joined to `current` by an abduction. */
function queueAbductedNeighbours(o: ChildOrdering, current: Node, queue: Node[]): void {
  for (const edgeAbduction of o.edgeAbductions ?? []) {
    const e = edgeAbduction as EdgeAbduction;
    let other: Node | undefined;
    if (e.currentFrom === current) other = e.currentTo;
    else if (e.currentTo === current) other = e.currentFrom;
    if (other !== undefined && o.expected.has(other)) queue.push(other);
  }
}

/** Part of Go's `PlaceChildrenOrder`: orders the children breadth first from `start`. */
function orderBreadthFirst(o: ChildOrdering, start: Node): void {
  const visited = new Set<Node>();
  const queue: Node[] = [start];
  while (queue.length > 0) {
    const current = queue.shift() as Node;
    if (visited.has(current)) continue;
    visited.add(current);
    if (o.orderedSet.has(current)) continue;
    appendChild(o, current);
    queueAbductedNeighbours(o, current, queue);
  }
}

/**
 * Go's `PlaceChildrenOrder`: the children of a container in the order they are placed: those
 * without abducted edges to a sibling first, then breadth first from the least connected.
 */
export function placeChildrenOrder(
  _ctx: RunContext,
  nodes: readonly (Node | undefined)[],
  edgeAbductions: readonly (EdgeAbduction | undefined)[] | undefined
): Node[] {
  const { expected, connected } = childConnections(nodes, edgeAbductions);
  const o: ChildOrdering = {
    expected,
    connected,
    edgeAbductions,
    ordered: [],
    orderedSet: new Set<Node>(),
  };
  const children = nodes as Node[];
  for (const node of children) if ((connected.get(node)?.size ?? 0) === 0) appendChild(o, node);
  while (o.ordered.length < nodes.length) orderBreadthFirst(o, leastConnectedChild(o, children));
  return o.ordered;
}
