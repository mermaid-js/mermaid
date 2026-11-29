// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/layoutgraph/connected_set.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/layoutgraph/connected_set.go (d2 411e9ce52):
// `ConnectedNodeSet` with `connectedOwners`. Go's pooled scratch (`connectedSetScratch`,
// `retainable`, `release`) is made for each call.

import type { Graph } from './graph.ts';
import { adjacent, isDescendantOf } from './node-geometry.ts';
import type { Node } from './node.ts';
import { connectedNodes } from './node-reachability.ts';

/** Go's `connectedOwners`: the usual single owner, and any more. */
class ConnectedOwners {
  readonly first = new Map<Node, Node>();
  readonly more = new Map<Node, Node[]>();

  /** Go's `add`. */
  add(child: Node, parent: Node): void {
    if (this.first.get(child) === undefined) {
      this.first.set(child, parent);
      return;
    }
    const list = this.more.get(child);
    if (list === undefined) this.more.set(child, [parent]);
    else list.push(parent);
  }
}

/** Part of Go's `ConnectedNodeSet`: each container owns its children, unless one is excluded. */
function addContainerOwners(
  graph: Graph,
  excluded: ReadonlySet<Node>,
  owners: ConnectedOwners,
  excludedChildren: Map<Node, boolean>
): void {
  for (const [container, children] of graph.containers) {
    if (container === undefined) continue;
    const blocked = children.some((child) => excluded.has(child));
    excludedChildren.set(container, blocked);
    if (blocked || excluded.has(container)) continue;
    for (const child of children) owners.add(child, container);
  }
}

/** Part of Go's `ConnectedNodeSet`: a cluster vessel owns its container members' children. */
function addClusterOwners(
  graph: Graph,
  owners: ConnectedOwners,
  excludedChildren: Map<Node, boolean>
): void {
  for (const [vessel, cluster] of graph.clusters) {
    for (const member of cluster.nodes) {
      if (!member.isContainer || excludedChildren.get(member) === true) continue;
      for (const child of graph.containers.get(member) ?? []) owners.add(child, vessel);
    }
  }
}

function ownersOf(
  graph: Graph,
  excluded: ReadonlySet<Node>
): { owners: ConnectedOwners; excludedChildren: Map<Node, boolean> } {
  const owners = new ConnectedOwners();
  const excludedChildren = new Map<Node, boolean>();
  addContainerOwners(graph, excluded, owners, excludedChildren);
  addClusterOwners(graph, owners, excludedChildren);
  return { owners, excludedChildren };
}

function isBlocked(node: Node, current: Node, excludedNodes: readonly Node[]): boolean {
  for (const e of excludedNodes) {
    if (
      isDescendantOf(current, e) ||
      (isDescendantOf(e, current) && !isDescendantOf(node, current))
    ) {
      return true;
    }
  }
  return false;
}

/** The breadth-first walk of Go's `ConnectedNodeSet`: its queue, seen set and lookups. */
interface ConnectedWalk {
  graph: Graph;
  excluded: ReadonlySet<Node>;
  owners: ConnectedOwners;
  excludedChildren: Map<Node, boolean>;
  queue: Node[];
  seen: Set<Node>;
}

function enqueue(walk: ConnectedWalk, n: Node): void {
  if (!walk.seen.has(n)) {
    walk.seen.add(n);
    walk.queue.push(n);
  }
}

/** Part of Go's `ConnectedNodeSet`: the children of a vessel's container members. */
function enqueueVesselChildren(walk: ConnectedWalk, current: Node): void {
  for (const member of walk.graph.clusters.get(current)?.nodes ?? []) {
    if (!member.isContainer) continue;
    for (const child of walk.graph.containers.get(member) ?? []) enqueue(walk, child);
  }
}

/** Part of Go's `ConnectedNodeSet`: every neighbour of one reached node, in Go's order. */
function enqueueNeighbours(walk: ConnectedWalk, current: Node): void {
  for (const edge of current.edges) {
    const adj = adjacent(current, edge);
    if (!walk.excluded.has(adj)) enqueue(walk, adj);
  }
  if (current.isClusterVessel) enqueueVesselChildren(walk, current);
  const owner = walk.owners.first.get(current);
  if (owner !== undefined) enqueue(walk, owner);
  for (const more of walk.owners.more.get(current) ?? []) enqueue(walk, more);
  if (!walk.excluded.has(current) && walk.excludedChildren.get(current) !== true) {
    for (const child of walk.graph.containers.get(current) ?? []) enqueue(walk, child);
  }
}

/**
 * Go's `(*Node).ConnectedNodeSet`: the members `connectedNodes` returns, in no promised order.
 * Small or flat graphs take `connectedNodes` itself, as in Go.
 */
export function connectedNodeSet(node: Node, excludedNodes: readonly Node[], graph: Graph): Node[] {
  if (graph.nodes.length < 32 || (graph.clusters.size === 0 && graph.containers.size <= 1)) {
    return connectedNodes(node, excludedNodes, graph);
  }
  const excluded = new Set(excludedNodes);
  const { owners, excludedChildren } = ownersOf(graph, excluded);
  const nodes: Node[] = [];
  const walk: ConnectedWalk = {
    graph,
    excluded,
    owners,
    excludedChildren,
    queue: [node],
    seen: new Set<Node>([node]),
  };
  // The loop reaches the nodes it appends: an array's iterator reads its length each step.
  for (const current of walk.queue) {
    if (isBlocked(node, current, excludedNodes)) continue;
    nodes.push(current);
    enqueueNeighbours(walk, current);
  }
  return nodes;
}
