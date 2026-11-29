// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/layoutgraph/node.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/layoutgraph/node.go, packing_access.go and
// placement_access.go (d2 411e9ce52): which nodes a node reaches. `allReachableNodesGuarded`
// (exported as `AllReachableNodesContext`), `reachableNodesGuarded` (`ReachableNodesContext`),
// `reachabilityIsDescendantOf` and `connectedNodes` (`ConnectedNodes`).

import { isActiveCluster } from './cluster.ts';
import type { Graph } from './graph.ts';
import { ancestryParent } from './graph-walk.ts';
import { adjacent, isDescendantOf } from './node-geometry.ts';
import { orderedNears } from './node.ts';
import type { Node } from './node.ts';
import { sentinelNode } from './node-routing.ts';
import { isActiveSequence } from './sequence.ts';
import type { WorkStepper } from './work.ts';
import { graphOf } from './node-deref.ts';

/**
 * Go's `reachabilityIsDescendantOf`: `isDescendantOf`'s ancestry order, one unit per hop, so
 * that a deep hierarchy cannot pass the budget.
 */
function reachabilityIsDescendantOf(
  maybeDescendant: Node,
  maybeAncestor: Node,
  guard: WorkStepper
): boolean {
  let current: Node | undefined = maybeDescendant;
  for (;;) {
    guard.step();
    if (maybeAncestor === current) return true;
    if (current === undefined) return false;
    current = ancestryParent(current);
  }
}

/** The state of one `reachableNodesGuarded` walk. */
interface Walk {
  node: Node;
  graph: Graph;
  shouldVisit: (n: Node) => boolean;
  ignore: ReadonlySet<Node> | undefined;
  guard: WorkStepper;
  visitQueue: Node[];
  reachedOrVisited: Set<Node>;
}

function queue(w: Walk, n: Node): void {
  if (w.ignore?.has(n) === true) return;
  if (w.reachedOrVisited.has(n)) return;
  if (!w.shouldVisit(n)) return;
  w.reachedOrVisited.add(n);
  w.visitQueue.push(n);
}

function queueTrees(w: Walk, curr: Node): void {
  const trees = w.graph.trees.get(curr);
  if (trees !== undefined) {
    for (const tree of trees) {
      w.guard.step();
      queue(w, tree.node);
    }
    return;
  }
  const tree = w.graph.nodeToTree.get(curr);
  if (tree === undefined) return;
  queue(w, tree.parent === undefined ? sentinelNode(tree) : tree.parent.node);
  for (const c of tree.children) {
    w.guard.step();
    queue(w, c.node);
  }
}

function queueNears(w: Walk, curr: Node): void {
  const nears = orderedNears(curr);
  if (curr.isClusterVessel) {
    for (const cn of w.graph.clusters.get(curr)?.nodes ?? []) nears.push(...orderedNears(cn));
  }
  for (let near of nears) {
    w.guard.step();
    const { cluster, sequence } = near;
    if (cluster !== undefined && isActiveCluster(cluster)) near = cluster.vessel;
    else if (sequence !== undefined && isActiveSequence(sequence)) near = sequence.vessel;
    if (near.container !== w.node.container) continue;
    queue(w, near);
  }
}

function queueContainers(w: Walk, curr: Node): void {
  if (curr.sequence !== undefined) {
    for (const step of curr.sequence.nodes) {
      w.guard.step();
      queue(w, step);
    }
  }
  if (curr.isClusterVessel) {
    for (const member of w.graph.clusters.get(curr)?.nodes ?? []) {
      w.guard.step();
      queue(w, member);
    }
  }
  for (const otherNode of w.graph.nodes) {
    w.guard.step();
    if (w.reachedOrVisited.has(otherNode)) continue;
    const isDescendant =
      reachabilityIsDescendantOf(curr, otherNode, w.guard) ||
      reachabilityIsDescendantOf(otherNode, curr, w.guard);
    if (isDescendant) queue(w, otherNode);
  }
}

/** The options of a reachability walk (Go's three booleans). */
export interface ReachOptions {
  includeContainers: boolean;
  includeNears: boolean;
  traverseTrees: boolean;
}

/**
 * Go's `(*Node).reachableNodesGuarded` (`ReachableNodesContext`): the nodes `node` reaches in
 * breadth-first order, itself first, through edges and, by `options`, trees, nears and
 * containers. `shouldVisit` filters what is queued; `ignore` is never queued. One unit per
 * node visited and per neighbour looked at.
 */
export function reachableNodesContext(
  node: Node,
  shouldVisit: (n: Node) => boolean,
  options: ReachOptions,
  ignore: ReadonlySet<Node> | undefined,
  guard: WorkStepper
): Node[] {
  const graph = graphOf(node);
  const reachableNodes: Node[] = [];
  const w: Walk = {
    node,
    graph,
    shouldVisit,
    ignore,
    guard,
    visitQueue: [node],
    reachedOrVisited: new Set([node]),
  };
  // The loop reaches the nodes it appends: an array's iterator reads its length each step.
  for (const curr of w.visitQueue) {
    guard.step();
    const includeNode = !(options.traverseTrees && graph.nodeToTree.has(curr));
    if (includeNode) reachableNodes.push(curr);
    w.reachedOrVisited.add(curr);
    for (const e of curr.edges) {
      guard.step();
      queue(w, adjacent(curr, e));
    }
    if (options.traverseTrees) queueTrees(w, curr);
    if (options.includeNears) queueNears(w, curr);
    if (options.includeContainers) queueContainers(w, curr);
  }
  return reachableNodes;
}

/** Go's `(*Node).allReachableNodesGuarded` (`AllReachableNodesContext`): every node visits. */
export function allReachableNodesContext(
  node: Node,
  options: ReachOptions,
  ignore: ReadonlySet<Node> | undefined,
  guard: WorkStepper
): Node[] {
  return reachableNodesContext(node, () => true, options, ignore, guard);
}

/** The state of one `connectedNodes` walk. */
interface Connected {
  queue: Node[];
  inQueue: Set<Node>;
}

function addQueue(c: Connected, n: Node): void {
  if (!c.inQueue.has(n)) {
    c.queue.push(n);
    c.inQueue.add(n);
  }
}

function blockedByExcluded(node: Node, curr: Node, excludedNodes: readonly Node[]): boolean {
  for (const excluded of excludedNodes) {
    if (isDescendantOf(curr, excluded)) return true;
    if (isDescendantOf(excluded, curr) && !isDescendantOf(node, curr)) return true;
  }
  return false;
}

/** `nodeIsChild` and `excludedNodeIsChild` of Go's container scans. */
function childScan(
  children: readonly Node[],
  curr: Node,
  excludedSet: ReadonlySet<Node>
): { nodeIsChild: boolean; excludedNodeIsChild: boolean } {
  let nodeIsChild = false;
  for (const child of children) {
    if (child === curr) nodeIsChild = true;
    if (excludedSet.has(child)) return { nodeIsChild, excludedNodeIsChild: true };
  }
  return { nodeIsChild, excludedNodeIsChild: false };
}

function queueClusterOwners(
  c: Connected,
  curr: Node,
  mainGraph: Graph,
  excludedSet: ReadonlySet<Node>
): void {
  for (const [vessel, cluster] of mainGraph.clusters) {
    for (const n of cluster.nodes) {
      if (!n.isContainer) continue;
      const scan = childScan(mainGraph.containers.get(n) ?? [], curr, excludedSet);
      if (scan.excludedNodeIsChild) continue;
      if (scan.nodeIsChild) addQueue(c, vessel);
    }
  }
}

function queueContainerOwners(
  c: Connected,
  curr: Node,
  mainGraph: Graph,
  excludedSet: ReadonlySet<Node>
): void {
  for (const [container, children] of mainGraph.containers) {
    if (container === undefined || excludedSet.has(container)) continue;
    // A node's container comes along, unless an excluded node is in it too.
    const scan = childScan(children, curr, excludedSet);
    if (scan.excludedNodeIsChild) continue;
    if (scan.nodeIsChild) addQueue(c, container);
    // A container brings everything inside it.
    if (curr === container) {
      for (const child of mainGraph.containers.get(curr) ?? []) addQueue(c, child);
    }
  }
}

/** Part of Go's `ConnectedNodes`: the other ends of `curr`'s edges, unless excluded. */
function queueEdgeNeighbours(c: Connected, curr: Node, excludedSet: ReadonlySet<Node>): void {
  for (const e of curr.edges) {
    const connected = adjacent(curr, e);
    if (excludedSet.has(connected)) continue;
    addQueue(c, connected);
  }
}

/** Part of Go's `ConnectedNodes`: the children of a cluster vessel's container members. */
function queueMemberChildren(c: Connected, curr: Node, mainGraph: Graph): void {
  for (const n of mainGraph.clusters.get(curr)?.nodes ?? []) {
    if (!n.isContainer) continue;
    for (const child of mainGraph.containers.get(n) ?? []) addQueue(c, child);
  }
}

/**
 * Go's `(*Node).connectedNodes` (`ConnectedNodes`): the nodes that move with `node`, itself
 * first: by edges, by shared containers and through cluster members that are containers,
 * leaving out `excludedNodes` and their containers. Go reads `mainGraph.clusters` and
 * `mainGraph.containers` in map order, so the list's order (not its members) follows the
 * maps' insertion order here.
 */
export function connectedNodes(
  node: Node,
  excludedNodes: readonly Node[],
  mainGraph: Graph
): Node[] {
  const nodes: Node[] = [];
  const c: Connected = { queue: [node], inQueue: new Set([node]) };
  const excludedSet = new Set(excludedNodes);
  for (const curr of c.queue) {
    if (blockedByExcluded(node, curr, excludedNodes)) continue;
    nodes.push(curr);
    queueEdgeNeighbours(c, curr, excludedSet);
    // A cluster member may be a container: its children come along.
    if (curr.isClusterVessel) queueMemberChildren(c, curr, mainGraph);
    queueClusterOwners(c, curr, mainGraph, excludedSet);
    queueContainerOwners(c, curr, mainGraph, excludedSet);
  }
  return nodes;
}
