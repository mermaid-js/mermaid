// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/hierarchy/discovery.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/hierarchy/discovery.go (d2 411e9ce52):
// `findCycleEdges`, `findCycleEdgesGuarded` and `markComponentFeedback`: the feedback edges
// whose reversal makes the directed graph acyclic; and `chargeHierarchySort`.
// cspell:ignore Eades Kosaraju's indegree outdegree

import { directedEndpoints } from '../layoutgraph/edge-arrows.ts';
import type { Edge } from '../layoutgraph/edge.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { adjacent } from '../layoutgraph/node-geometry.ts';
import { isTargetedTo } from '../layoutgraph/node-placement-access.ts';
import { sortNodesById } from '../layoutgraph/node.ts';
import type { Node } from '../layoutgraph/node.ts';
import { MAX_ENGINE_WORK_UNITS, WorkGuard } from '../limits/work.ts';
import { bitsLen } from '../go-math/index.ts';

/** Go's `chargeHierarchySort`: n·⌈log2 n⌉ units for sorting `n` values. */
export function chargeHierarchySort(guard: WorkGuard, n: number): void {
  if (n < 2) return;
  guard.add(n * bitsLen(n - 1));
}

const VISITING = 1;
const VISITED = 2;

interface Frame {
  node: Node;
  next: number;
}

/** Go's `findCycleEdges`: the feedback edges inside each strongly connected component. */
export function findCycleEdges(g: Graph): Set<Edge> {
  return findCycleEdgesGuarded(
    g,
    new WorkGuard('FindCycleEdges', MAX_ENGINE_WORK_UNITS, g.renderBudget)
  );
}

/** One depth-first search from `start`, appending to `finished`; whether it met a cycle. */
function visitFrom(
  start: Node,
  color: Map<Node, number>,
  finished: Node[],
  guard: WorkGuard
): boolean {
  let hasCycle = false;
  color.set(start, VISITING);
  const stack: Frame[] = [{ node: start, next: 0 }];
  while (stack.length > 0) {
    guard.step();
    const top = stack[stack.length - 1] as Frame;
    if (top.next === top.node.edges.length) {
      color.set(top.node, VISITED);
      finished.push(top.node);
      stack.pop();
      continue;
    }
    const edge = top.node.edges[top.next] as Edge;
    top.next++;
    const ends = directedEndpoints(edge);
    if (ends?.from !== top.node) continue;
    const state = color.get(ends.to) ?? 0;
    if (state === 0) {
      color.set(ends.to, VISITING);
      stack.push({ node: ends.to, next: 0 });
    } else if (state === VISITING) {
      hasCycle = true;
    }
  }
  return hasCycle;
}

/** Kosaraju's first pass, with an explicit stack: the nodes in finishing order, and a cycle seen. */
function finishingOrder(g: Graph, guard: WorkGuard): { finished: Node[]; hasCycle: boolean } {
  const color = new Map<Node, number>();
  let hasCycle = false;
  const finished: Node[] = [];
  for (const node of g.nodes) {
    guard.step();
    if ((color.get(node) ?? 0) !== 0) continue;
    if (visitFrom(node, color, finished, guard)) hasCycle = true;
  }
  return { finished, hasCycle };
}

/** Kosaraju's second pass: the strong components, walking incoming edges in reverse finishing order. */
function strongComponents(finished: readonly Node[], guard: WorkGuard): Map<Node, number> {
  const component = new Map<Node, number>();
  let count = 0;
  for (let i = finished.length - 1; i >= 0; i--) {
    guard.step();
    const root = finished[i] as Node;
    if (component.has(root)) continue;
    const id = count++;
    component.set(root, id);
    const queue = [root];
    for (const current of queue) {
      for (const edge of current.edges) {
        guard.step();
        const ends = directedEndpoints(edge);
        if (ends?.to === current && !component.has(ends.from)) {
          component.set(ends.from, id);
          queue.push(ends.from);
        }
      }
    }
  }
  return component;
}

/** Go's `findCycleEdgesGuarded`: an empty set when the graph has no directed cycle. */
export function findCycleEdgesGuarded(g: Graph, guard: WorkGuard): Set<Edge> {
  const { finished, hasCycle } = finishingOrder(g, guard);
  const reverse = new Set<Edge>();
  if (!hasCycle) return reverse;
  const component = strongComponents(finished, guard);
  const componentEdges: Edge[][] = [];
  const componentCount = new Set(component.values()).size;
  for (let i = 0; i < componentCount; i++) componentEdges.push([]);
  for (const edge of g.edges) {
    guard.step();
    const id = component.get(edge.from);
    if (id !== undefined && id === component.get(edge.to)) componentEdges[id]?.push(edge);
  }
  for (const edges of componentEdges) {
    guard.step();
    if (edges.length > 0) markComponentFeedback(edges, reverse, guard);
  }
  return reverse;
}

/** The incoming and outgoing edges of each node of one component, while it is pruned. */
interface Feedback {
  incoming: Map<Node, Set<Edge>>;
  outgoing: Map<Node, Set<Edge>>;
  nodes: Set<Node>;
  guard: WorkGuard;
}

function edgeSet(map: Map<Node, Set<Edge>>, n: Node): Set<Edge> {
  let set = map.get(n);
  if (set === undefined) {
    set = new Set();
    map.set(n, set);
  }
  return set;
}

function sizeOf(map: ReadonlyMap<Node, ReadonlySet<Edge>>, n: Node | undefined): number {
  return n === undefined ? 0 : (map.get(n)?.size ?? 0);
}

function dropNode(f: Feedback, n: Node): void {
  f.nodes.delete(n);
  f.outgoing.delete(n);
  f.incoming.delete(n);
}

/** Removes `n`'s edges from its neighbours, and a neighbour left without edges. */
function pruneNode(f: Feedback, n: Node): void {
  for (const [own, other] of [
    [f.incoming, f.outgoing],
    [f.outgoing, f.incoming],
  ] as const) {
    for (const e of own.get(n) ?? []) {
      f.guard.step();
      const adj = adjacent(n, e);
      const adjEdges = other.get(adj);
      adjEdges?.delete(e);
      if (sizeOf(other, adj) === 0 && sizeOf(own, adj) === 0) dropNode(f, adj);
    }
  }
  dropNode(f, n);
}

/** Prunes every sink (`outgoing` empty) or source, repeatedly, until none is left. */
function pruneAll(f: Feedback, order: readonly Node[], sinks: boolean): void {
  for (;;) {
    let found = false;
    for (const n of order) {
      f.guard.step();
      if (!f.nodes.has(n)) continue;
      if (sizeOf(sinks ? f.outgoing : f.incoming, n) === 0) {
        found = true;
        pruneNode(f, n);
      }
    }
    if (!found) return;
  }
}

/** The node with the largest outdegree minus indegree, then more edges, then the smaller id. */
function maxDifferenceNode(f: Feedback, order: readonly Node[]): Node {
  let maxNode: Node | undefined;
  let maxDiff = -Infinity;
  for (const node of order) {
    f.guard.step();
    if (!f.nodes.has(node)) continue;
    const diff = sizeOf(f.outgoing, node) - sizeOf(f.incoming, node);
    if (diff > maxDiff) {
      maxDiff = diff;
      maxNode = node;
    } else if (diff === maxDiff) {
      const nEdges = sizeOf(f.outgoing, node) + sizeOf(f.incoming, node);
      const nMaxEdges = sizeOf(f.outgoing, maxNode) + sizeOf(f.incoming, maxNode);
      if (nEdges > nMaxEdges) {
        maxNode = node;
      } else if (
        sizeOf(f.incoming, node) === sizeOf(f.incoming, maxNode) &&
        maxNode !== undefined &&
        node.id < maxNode.id
      ) {
        maxNode = node;
      }
    }
  }
  return maxNode as Node;
}

/**
 * Go's `markComponentFeedback`, the heuristic of Eades, Lin and Smyth: prune sinks and
 * sources, then take the node with the largest outdegree minus indegree and reverse its
 * remaining incoming edges; repeat until the component is empty.
 */
export function markComponentFeedback(
  componentEdges: readonly Edge[],
  reverse: Set<Edge>,
  guard: WorkGuard
): void {
  const f: Feedback = { incoming: new Map(), outgoing: new Map(), nodes: new Set(), guard };
  const nodeOrder: Node[] = [];
  const addNode = (n: Node): void => {
    if (f.nodes.has(n)) return;
    f.nodes.add(n);
    nodeOrder.push(n);
  };
  for (const e of componentEdges) {
    guard.step();
    addNode(e.from);
    addNode(e.to);
    const backwards = isTargetedTo(e, e.from);
    edgeSet(backwards ? f.incoming : f.outgoing, e.from).add(e);
    edgeSet(backwards ? f.outgoing : f.incoming, e.to).add(e);
  }
  chargeHierarchySort(guard, nodeOrder.length);
  sortNodesById(nodeOrder);
  while (f.nodes.size > 0) {
    guard.step();
    pruneAll(f, nodeOrder, true);
    pruneAll(f, nodeOrder, false);
    if (f.nodes.size === 0) continue;
    const maxNode = maxDifferenceNode(f, nodeOrder);
    for (const e of f.incoming.get(maxNode) ?? []) {
      guard.step();
      reverse.add(e);
      f.incoming.get(maxNode)?.delete(e);
      f.outgoing.get(adjacent(maxNode, e))?.delete(e);
    }
    pruneNode(f, maxNode);
  }
}
