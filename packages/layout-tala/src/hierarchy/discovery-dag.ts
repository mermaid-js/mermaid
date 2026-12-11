// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/hierarchy/discovery.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/hierarchy/discovery.go (d2 411e9ce52): the
// simple DAG that ranking takes: `makeSimpleDAG`, `topologicalOrder`,
// `reverseEdges`, `removeDuplicateEdges` and `mapDAGToGraphLevels`.
// cspell:ignore indegree

import { InvariantError } from '../invariant/errors.ts';
import { directedEndpoints } from '../layoutgraph/edge-arrows.ts';
import { NO_ARROWHEAD, TRIANGLE_ARROWHEAD } from '../layoutgraph/edge-style.ts';
import type { Edge } from '../layoutgraph/edge.ts';
import { addNode } from '../layoutgraph/graph-validation.ts';
import { connect, newGraph } from '../layoutgraph/graph.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import {
  hierarchyRankWeight,
  replaceEdgesUnchecked,
  setHierarchyRankWeight,
} from '../layoutgraph/hierarchy-access.ts';
import { compareEntityIds, entityId } from '../layoutgraph/id.ts';
import type { EntityId } from '../layoutgraph/id.ts';
import { newNode, sortNodesById } from '../layoutgraph/node.ts';
import type { Node } from '../layoutgraph/node.ts';
import { MAX_ENGINE_WORK_UNITS, WorkGuard } from '../limits/work.ts';
import { sortFunc } from '../xsort/index.ts';
import { chargeHierarchySort, findCycleEdges } from './discovery-cycles.ts';
import { isHierarchyStructuralEdge } from './placement-node.ts';
import { heapPop, heapPush } from './rank-queue.ts';

function connectDirected(dag: Graph, from: Node, to: Node): void {
  const e = connect(dag, from, to);
  e.sourceArrowhead = NO_ARROWHEAD;
  e.targetArrowhead = TRIANGLE_ARROWHEAD;
}

/** The DAG's nodes, one per node of `g`, and its directed edges; the undirected ones apart. */
function copyDirected(
  g: Graph,
  guard: WorkGuard
): { dag: Graph; nodes: Map<Node, Node>; neutral: Edge[] } {
  const dag = newGraph();
  if (g.renderBudget !== undefined) dag.renderBudget = g.renderBudget;
  const nodes = new Map<Node, Node>();
  for (const n of g.nodes) {
    guard.step();
    const copy = addNode(dag, newNode(n.id, n.width, n.height));
    copy.d2Id = n.d2Id;
    nodes.set(n, copy);
  }
  const neutral: Edge[] = [];
  for (const edge of g.edges) {
    guard.step();
    if (!isHierarchyStructuralEdge(edge)) continue;
    const ends = directedEndpoints(edge);
    if (ends === undefined) neutral.push(edge);
    else connectDirected(dag, nodes.get(ends.from) as Node, nodes.get(ends.to) as Node);
  }
  return { dag, nodes, neutral };
}

/**
 * Go's `makeSimpleDAG`: the directed edges of `g` with the feedback edges reversed, each
 * undirected edge along a topological order, duplicates merged into one edge of summed rank
 * weight, and the edges numbered 1, 2, … by (source id, target id).
 */
export function makeSimpleDAG(g: Graph): Graph {
  const guard = new WorkGuard('MakeSimpleDAG', MAX_ENGINE_WORK_UNITS, g.renderBudget);
  const { dag, nodes, neutral } = copyDirected(g, guard);
  reverseEdges(findCycleEdges(dag));
  if (neutral.length > 0) {
    const order = topologicalOrder(dag, guard);
    for (const edge of neutral) {
      guard.step();
      let from = nodes.get(edge.from) as Node;
      let to = nodes.get(edge.to) as Node;
      if ((order.get(from) as number) > (order.get(to) as number)) [from, to] = [to, from];
      connectDirected(dag, from, to);
    }
  }
  removeDuplicateEdges(dag);
  // Simple edges have unique ends: number them by those, so that pivot ties do not depend on
  // declaration order.
  chargeHierarchySort(guard, dag.edges.length);
  sortFunc(dag.edges, (a, b) => {
    const byFrom = compareEntityIds(a.from.id, b.from.id);
    if (byFrom !== 0) return byFrom;
    return compareEntityIds(a.to.id, b.to.id);
  });
  dag.edges.forEach((edge, i) => {
    guard.step();
    edge.id = entityId(i + 1);
  });
  return dag;
}

/**
 * Go's `topologicalOrder`: Kahn's order, smallest id first, extending the directed precedence
 * to a total order that the undirected edges can follow without making a cycle.
 */
export function topologicalOrder(dag: Graph, guard: WorkGuard): Map<Node, number> {
  chargeHierarchySort(guard, dag.nodes.length);
  const nodes = [...dag.nodes];
  sortNodesById(nodes);
  const index = new Map<Node, number>();
  const indegree = Array.from({ length: nodes.length }, () => 0);
  nodes.forEach((node, i) => {
    guard.step();
    index.set(node, i);
  });
  for (const edge of dag.edges) {
    guard.step();
    const to = index.get(edge.to) as number;
    indegree[to] = (indegree[to] as number) + 1;
  }
  const ready: number[] = [];
  indegree.forEach((degree, i) => {
    guard.step();
    if (degree === 0) heapPush(ready, i);
  });
  const order = new Map<Node, number>();
  while (ready.length > 0) {
    guard.step();
    const n = nodes[heapPop(ready)] as Node;
    order.set(n, order.size);
    for (const edge of n.edges) {
      guard.step();
      if (edge.from !== n) continue;
      const to = index.get(edge.to) as number;
      indegree[to] = (indegree[to] as number) - 1;
      if (indegree[to] === 0) heapPush(ready, to);
    }
  }
  if (order.size !== nodes.length) {
    throw new InvariantError('directed hierarchy still contains a cycle');
  }
  return order;
}

/**
 * Go's `reverseEdges`: swaps each edge's ends. The arrowheads stay, so `a -> b` becomes
 * `b -> a`, not `b <- a`.
 */
export function reverseEdges(edges: ReadonlySet<Edge>): void {
  const first = edges.values().next().value;
  const guard = new WorkGuard(
    'ReverseEdges',
    MAX_ENGINE_WORK_UNITS,
    first?.from.graph?.renderBudget
  );
  for (let i = 0; i < edges.size; i++) guard.step();
  for (const e of edges) [e.from, e.to] = [e.to, e.from];
}

/**
 * Go's `removeDuplicateEdges`: one edge for each (from, to), the first, carrying the summed
 * rank weight of all of them. Every edge must be directed.
 */
export function removeDuplicateEdges(g: Graph): void {
  const guard = new WorkGuard('RemoveDuplicateEdges', MAX_ENGINE_WORK_UNITS, g.renderBudget);
  const edges = new Map<Node, Map<Node, Edge>>();
  const uniqueEdges: Edge[] = [];
  const rankWeights = new Map<Edge, number>();
  for (const e of g.edges) {
    guard.step();
    let fromEdges = edges.get(e.from);
    if (fromEdges === undefined) {
      fromEdges = new Map();
      edges.set(e.from, fromEdges);
    }
    const retained = fromEdges.get(e.to);
    if (retained !== undefined) {
      rankWeights.set(retained, (rankWeights.get(retained) as number) + hierarchyRankWeight(e));
    } else {
      fromEdges.set(e.to, e);
      uniqueEdges.push(e);
      rankWeights.set(e, hierarchyRankWeight(e));
    }
  }
  for (const e of uniqueEdges) setHierarchyRankWeight(e, rankWeights.get(e) as number);
  replaceEdgesUnchecked(g, uniqueEdges);
}

/** Go's `mapDAGToGraphLevels`: the DAG's levels, by node id, on the nodes of `g`. */
export function mapDAGToGraphLevels(
  g: Graph,
  dagNodeToLevel: ReadonlyMap<Node, number>
): Map<Node, number> {
  const idToNode = new Map<EntityId, Node>();
  for (const n of g.nodes) idToNode.set(n.id, n);
  const nodeToLevel = new Map<Node, number>();
  for (const [dagNode, level] of dagNodeToLevel) {
    nodeToLevel.set(idToNode.get(dagNode.id) as Node, level);
  }
  return nodeToLevel;
}
