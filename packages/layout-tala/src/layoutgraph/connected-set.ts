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

function ownersOf(
  graph: Graph,
  excluded: ReadonlySet<Node>
): { owners: ConnectedOwners; excludedChildren: Map<Node, boolean> } {
  const owners = new ConnectedOwners();
  const excludedChildren = new Map<Node, boolean>();
  for (const [container, children] of graph.containers) {
    if (container === undefined) continue;
    const blocked = children.some((child) => excluded.has(child));
    excludedChildren.set(container, blocked);
    if (blocked || excluded.has(container)) continue;
    for (const child of children) owners.add(child, container);
  }
  for (const [vessel, cluster] of graph.clusters) {
    for (const member of cluster.nodes) {
      if (!member.isContainer || excludedChildren.get(member) === true) continue;
      for (const child of graph.containers.get(member) ?? []) owners.add(child, vessel);
    }
  }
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
  const queue: Node[] = [node];
  const seen = new Set<Node>([node]);
  const add = (n: Node): void => {
    if (!seen.has(n)) {
      seen.add(n);
      queue.push(n);
    }
  };
  // The loop reaches the nodes it appends: an array's iterator reads its length each step.
  for (const current of queue) {
    if (isBlocked(node, current, excludedNodes)) continue;
    nodes.push(current);
    for (const edge of current.edges) {
      const adj = adjacent(current, edge);
      if (!excluded.has(adj)) add(adj);
    }
    if (current.isClusterVessel) {
      for (const member of graph.clusters.get(current)?.nodes ?? []) {
        if (!member.isContainer) continue;
        for (const child of graph.containers.get(member) ?? []) add(child);
      }
    }
    const owner = owners.first.get(current);
    if (owner !== undefined) add(owner);
    for (const more of owners.more.get(current) ?? []) add(more);
    if (!excluded.has(current) && excludedChildren.get(current) !== true) {
      for (const child of graph.containers.get(current) ?? []) add(child);
    }
  }
  return nodes;
}
