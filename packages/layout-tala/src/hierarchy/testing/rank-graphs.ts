// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/hierarchy/rank_correctness_test.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/hierarchy/rank_correctness_test.go and
// rank_testgraph_test.go (d2 411e9ce52): the graphs and costs the ranking specs share:
// `newDirectedGraph`, `isConnectedForRanker`, `rankCost`, `rankLevelsByID`, `minimumRankCost`
// and `manyExchangeRankGraph`. Test-only. rank_benchmark_test.go holds only `BenchmarkRankDAG`
// and its graph, a timing benchmark with no assertion, so it is not ported.
// cspell:ignore testgraph

import { TRIANGLE_ARROWHEAD } from '../../layoutgraph/edge-style.ts';
import { addNode } from '../../layoutgraph/graph-validation.ts';
import { addNodeUnchecked, connect, newGraph } from '../../layoutgraph/graph.ts';
import type { Graph } from '../../layoutgraph/graph.ts';
import { hierarchyRankWeight, setHierarchyRankWeight } from '../../layoutgraph/hierarchy-access.ts';
import { entityId } from '../../layoutgraph/id.ts';
import type { EntityId } from '../../layoutgraph/id.ts';
import { adjacent } from '../../layoutgraph/node-geometry.ts';
import { newNode } from '../../layoutgraph/node.ts';
import type { Node } from '../../layoutgraph/node.ts';

/** Go's `newDirectedGraph`: nodes 1..n, each pair a directed edge with id 1, 2, …. */
export function newDirectedGraph(
  nodeCount: number,
  edges: readonly (readonly [number, number])[] = []
): { g: Graph; nodes: Node[] } {
  const g = newGraph();
  const nodes: Node[] = [];
  for (let index = 0; index < nodeCount; index++) {
    nodes.push(addNode(g, newNode(entityId(index + 1), 1, 1)));
  }
  for (const [from, to] of edges) connectDirected(g, nodes[from] as Node, nodes[to] as Node);
  return { g, nodes };
}

/** An edge with the next id and a target arrowhead, as the Go tests make them. */
export function connectDirected(g: Graph, from: Node, to: Node, weight?: number): void {
  const edge = connect(g, from, to);
  edge.id = entityId(g.edges.length);
  edge.targetArrowhead = TRIANGLE_ARROWHEAD;
  if (weight !== undefined) setHierarchyRankWeight(edge, weight);
}

/** Go's `isConnectedForRanker`. */
export function isConnectedForRanker(g: Graph, nodes: readonly Node[]): boolean {
  const first = nodes[0] as Node;
  const seen = new Set<Node>([first]);
  const queue = [first];
  for (const node of queue) {
    for (const edge of node.edges) {
      const other = adjacent(node, edge);
      if (!seen.has(other)) {
        seen.add(other);
        queue.push(other);
      }
    }
  }
  return seen.size === nodes.length && g.edges.length > 0;
}

/** Go's `rankLevelsByID`. */
export function rankLevelsByID(
  nodes: readonly Node[],
  levels: ReadonlyMap<Node, number>
): Map<EntityId, number> {
  return new Map(nodes.map((node) => [node.id, levels.get(node) ?? 0]));
}

/** Go's `rankCost`: the weighted span of every edge; throws on an infeasible rank. */
export function rankCost(
  g: Graph,
  nodes: readonly Node[],
  levels: ReadonlyMap<Node, number>
): number {
  let cost = 0;
  for (const edge of g.edges) {
    const length = (levels.get(edge.to) ?? 0) - (levels.get(edge.from) ?? 0);
    if (length < 1) {
      const byId = JSON.stringify([...rankLevelsByID(nodes, levels)]);
      throw new Error(
        `infeasible rank: edge ${edge.from.id} -> ${edge.to.id} has length ${length}; levels=${byId}`
      );
    }
    cost += hierarchyRankWeight(edge) * length;
  }
  return cost;
}

/** Go's `minimumRankCost`: the cheapest feasible ranking, by trying every assignment. */
export function minimumRankCost(g: Graph, nodes: readonly Node[]): number {
  let best = Infinity;
  const levels = Array.from({ length: nodes.length }, () => 0);
  const score = (): void => {
    let cost = 0;
    for (const edge of g.edges) {
      const length =
        (levels[Number(edge.to.id) - 1] as number) - (levels[Number(edge.from.id) - 1] as number);
      if (length < 1) return;
      cost += hierarchyRankWeight(edge) * length;
    }
    best = Math.min(best, cost);
  };
  const assign = (index: number): void => {
    if (index === nodes.length) {
      score();
      return;
    }
    for (levels[index] = 0; levels[index] < nodes.length; levels[index]++) {
      assign(index + 1);
    }
  };
  assign(0);
  return best;
}

function weightedGraph(nodeCount: number): { g: Graph; nodes: Node[] } {
  const g = newGraph();
  const nodes: Node[] = [];
  for (let i = 0; i < nodeCount; i++) {
    const node = newNode(entityId(i + 1), 10, 10);
    nodes.push(node);
    addNodeUnchecked(g, node);
  }
  return { g, nodes };
}

/** Go's `manyExchangeRankGraph`: layered columns with skip edges, many simplex exchanges. */
export function manyExchangeRankGraph(width: number, height: number, edgeCount: number): Graph {
  const nodeCount = width * height;
  if (edgeCount < width * (height - 1) || edgeCount > (nodeCount * (nodeCount - 1)) / 2) {
    throw new Error(
      `invalid many-exchange rank graph size: ${width}x${height}, ${edgeCount} edges`
    );
  }
  const { g, nodes } = weightedGraph(nodeCount);
  const link = (fromLayer: number, fromColumn: number, toLayer: number, toColumn: number): void => {
    const from = fromLayer * width + fromColumn;
    const to = toLayer * width + toColumn;
    connectDirected(g, nodes[from] as Node, nodes[to] as Node, 1 + ((from * 31 + to * 17) % 997));
  };
  for (let layer = 0; layer + 1 < height; layer++) {
    for (let column = 0; column < width; column++) link(layer, column, layer + 1, column);
  }
  for (let span = 2; g.edges.length < edgeCount && span < height; span++) {
    for (let layer = 0; layer + span < height && g.edges.length < edgeCount; layer++) {
      for (let column = 0; column < width && g.edges.length < edgeCount; column++) {
        link(layer, column, layer + span, (column + span - 1) % width);
      }
    }
  }
  if (g.edges.length !== edgeCount) {
    throw new Error(`could only construct ${g.edges.length} of ${edgeCount} many-exchange edges`);
  }
  return g;
}
