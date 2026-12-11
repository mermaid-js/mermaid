// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/hierarchy/rank_graph.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/hierarchy/rank_graph.go (d2 411e9ce52):
// `newRankProblem`, which checks the DAG and indexes it, and `longestPathLevels`, the first
// feasible ranking.
// cspell:ignore indegree

import { hasSourceArrow, hasTargetArrow } from '../layoutgraph/edge-arrows.ts';
import type { Edge } from '../layoutgraph/edge.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { hierarchyRankWeight } from '../layoutgraph/hierarchy-access.ts';
import { compareEntityIds } from '../layoutgraph/id.ts';
import type { EntityId } from '../layoutgraph/id.ts';
import { adjacent } from '../layoutgraph/node-geometry.ts';
import { nodeDebugId } from '../layoutgraph/node-placement-access.ts';
import type { Node } from '../layoutgraph/node.ts';
import type { OptimizationWorkGuard } from '../limits/optimization.ts';
import { MAX_ENGINE_EDGES, MAX_ENGINE_NODES } from '../limits/work.ts';
import { compareNumbers } from '../go-sort/index.ts';
import { sortFunc } from '../xsort/index.ts';
import { checkedAdd, RANK_MIN_SPAN } from './rank-problem.ts';
import type { RankEdge, RankProblem } from './rank-problem.ts';
import { heapPop, heapPush } from './rank-queue.ts';

interface IndexedEdge {
  edge: Edge;
  from: number;
  to: number;
}

/** Go's `newRankProblem`: the nodes by id, the edges by (source, target, id), the pivot order. */
export function newRankProblem(g: Graph, guard: OptimizationWorkGuard): RankProblem {
  if (g.nodes.length > MAX_ENGINE_NODES) {
    throw new Error(`node count exceeds limit ${MAX_ENGINE_NODES}`);
  }
  if (g.edges.length > MAX_ENGINE_EDGES) {
    throw new Error(`edge count exceeds limit ${MAX_ENGINE_EDGES}`);
  }
  const nodes = [...g.nodes];
  guard.addSort(nodes.length);
  sortFunc(nodes, (a, b) => compareEntityIds(a.id, b.id));
  const index = indexNodes(nodes, guard);
  const { edges, seenEdges } = indexEdges(g, index, guard);
  guard.addSort(edges.length);
  sortFunc(edges, (a, b) => {
    const byFrom = compareNumbers(a.from, b.from);
    if (byFrom !== 0) return byFrom;
    const byTo = compareNumbers(a.to, b.to);
    if (byTo !== 0) return byTo;
    return compareEntityIds(a.edge.id, b.edge.id);
  });
  checkIncidence(nodes, edges, seenEdges, guard);
  checkConnected(nodes, index, guard);
  return buildProblem(nodes, edges, guard);
}

function indexNodes(nodes: readonly Node[], guard: OptimizationWorkGuard): Map<Node, number> {
  const index = new Map<Node, number>();
  nodes.forEach((node, i) => {
    guard.step();
    if (i > 0 && (nodes[i - 1] as Node).id === node.id) {
      throw new Error(`duplicate node ID ${node.id}`);
    }
    if (index.has(node)) throw new Error(`duplicate node ${nodeDebugId(node)}`);
    index.set(node, i);
  });
  return index;
}

/** Go's checks of one edge: inside the graph, no self edge, canonical arrows, a valid weight. */
function checkEdge(edge: Edge, from: number | undefined, to: number | undefined) {
  if (from === undefined || to === undefined) {
    throw new Error(`edge ${edge.id} references a node outside the graph`);
  }
  if (from === to) throw new Error(`self edge on ${nodeDebugId(edge.from)}`);
  if (hasSourceArrow(edge) || !hasTargetArrow(edge)) {
    throw new Error('canonical source-to-target directed edges required');
  }
  const weight = hierarchyRankWeight(edge);
  if (weight <= 0 || weight > MAX_ENGINE_EDGES) {
    throw new Error(`edge ${edge.id} has invalid rank weight ${weight}`);
  }
  return { from, to };
}

function indexEdges(
  g: Graph,
  index: ReadonlyMap<Node, number>,
  guard: OptimizationWorkGuard
): { edges: IndexedEdge[]; seenEdges: Set<Edge> } {
  const edges: IndexedEdge[] = [];
  const seenEdges = new Set<Edge>();
  const seenEdgeIds = new Set<EntityId>();
  const seenEndpoints = new Set<string>();
  for (const edge of g.edges) {
    guard.step();
    const { from, to } = checkEdge(edge, index.get(edge.from), index.get(edge.to));
    if (seenEdges.has(edge)) throw new Error(`duplicate edge reference ${edge.id}`);
    if (seenEdgeIds.has(edge.id)) throw new Error(`duplicate edge ID ${edge.id}`);
    const pair = `${from},${to}`;
    if (seenEndpoints.has(pair)) {
      throw new Error(
        `duplicate directed edge ${nodeDebugId(edge.from)} -> ${nodeDebugId(edge.to)}`
      );
    }
    seenEdges.add(edge);
    seenEdgeIds.add(edge.id);
    seenEndpoints.add(pair);
    edges.push({ edge, from, to });
  }
  return { edges, seenEdges };
}

function checkIncidentEdge(node: Node, edge: Edge, seenEdges: ReadonlySet<Edge>): void {
  if (edge.from !== node && edge.to !== node) {
    throw new Error(`malformed incident edge on ${nodeDebugId(node)}`);
  }
  if (!seenEdges.has(edge)) {
    throw new Error(`node ${nodeDebugId(node)} references an edge outside the graph`);
  }
}

/** How often each edge appears in its ends' lists, as its source and as its target. */
function countIncidence(
  nodes: readonly Node[],
  seenEdges: ReadonlySet<Edge>,
  guard: OptimizationWorkGuard
): Map<Edge, { from: number; to: number }> {
  const counts = new Map<Edge, { from: number; to: number }>();
  let incidentReferences = 0;
  for (const node of nodes) {
    for (const edge of node.edges) {
      guard.step();
      incidentReferences++;
      if (incidentReferences > MAX_ENGINE_EDGES * 2) {
        throw new Error(`incident edge references exceed limit ${MAX_ENGINE_EDGES * 2}`);
      }
      checkIncidentEdge(node, edge, seenEdges);
      const count = counts.get(edge) ?? { from: 0, to: 0 };
      if (edge.from === node) count.from++;
      else count.to++;
      counts.set(edge, count);
    }
  }
  return counts;
}

/** Every edge appears once in its source's list and once in its target's. */
function checkIncidence(
  nodes: readonly Node[],
  edges: readonly IndexedEdge[],
  seenEdges: ReadonlySet<Edge>,
  guard: OptimizationWorkGuard
): void {
  const counts = countIncidence(nodes, seenEdges, guard);
  for (const { edge } of edges) {
    guard.step();
    const count = counts.get(edge) ?? { from: 0, to: 0 };
    if (count.from !== 1 || count.to !== 1) {
      throw new Error(
        `edge ${edge.id} must appear once on each endpoint; got source=${count.from} target=${count.to}`
      );
    }
  }
}

function checkConnected(
  nodes: readonly Node[],
  index: ReadonlyMap<Node, number>,
  guard: OptimizationWorkGuard
): void {
  if (nodes.length <= 1) return;
  const seen = Array.from({ length: nodes.length }, () => false);
  seen[0] = true;
  const queue = [0];
  for (const uIndex of queue) {
    const u = nodes[uIndex] as Node;
    for (const edge of u.edges) {
      guard.step();
      const v = index.get(adjacent(u, edge)) as number;
      if (!seen[v]) {
        seen[v] = true;
        queue.push(v);
      }
    }
  }
  if (queue.length !== nodes.length) throw new Error('input graph is disconnected');
}

function buildProblem(
  nodes: Node[],
  edges: readonly IndexedEdge[],
  guard: OptimizationWorkGuard
): RankProblem {
  const problemEdges: RankEdge[] = [];
  const outgoingStart = Array.from({ length: nodes.length + 1 }, () => 0);
  for (const { edge, from, to } of edges) {
    guard.step();
    problemEdges.push({ from, to, weight: hierarchyRankWeight(edge), id: edge.id });
    outgoingStart[from + 1] = (outgoingStart[from + 1] as number) + 1;
  }
  for (let node = 0; node < nodes.length; node++) {
    guard.step();
    outgoingStart[node + 1] = (outgoingStart[node + 1] as number) + (outgoingStart[node] as number);
  }
  const pivotOrder: number[] = [];
  for (let edgeIndex = 0; edgeIndex < problemEdges.length; edgeIndex++) {
    guard.step();
    pivotOrder.push(edgeIndex);
  }
  guard.addSort(pivotOrder.length);
  sortFunc(pivotOrder, (a, b) =>
    compareEntityIds((problemEdges[a] as RankEdge).id, (problemEdges[b] as RankEdge).id)
  );
  return { nodes, edges: problemEdges, outgoingStart, pivotOrder };
}

/** Go's `(*rankProblem).longestPathLevels`: Kahn's order by node index, each edge spanning one. */
export function longestPathLevels(problem: RankProblem, guard: OptimizationWorkGuard): number[] {
  const indegree = Array.from({ length: problem.nodes.length }, () => 0);
  for (const edge of problem.edges) {
    guard.step();
    indegree[edge.to] = (indegree[edge.to] as number) + 1;
  }
  const ready: number[] = [];
  indegree.forEach((degree, node) => {
    guard.step();
    if (degree === 0) {
      heapPush(ready, node);
      guard.step();
    }
  });
  const levels = Array.from({ length: problem.nodes.length }, () => 0);
  let visited = 0;
  while (ready.length > 0) {
    guard.step();
    const u = heapPop(ready);
    visited++;
    const end = problem.outgoingStart[u + 1] as number;
    for (let edgeIndex = problem.outgoingStart[u] as number; edgeIndex < end; edgeIndex++) {
      guard.step();
      const edge = problem.edges[edgeIndex] as RankEdge;
      const candidate = checkedAdd(levels[u] as number, RANK_MIN_SPAN, 'initial level');
      levels[edge.to] = Math.max(levels[edge.to] as number, candidate);
      indegree[edge.to] = (indegree[edge.to] as number) - 1;
      if (indegree[edge.to] === 0) {
        heapPush(ready, edge.to);
        guard.step();
      }
    }
  }
  if (visited !== problem.nodes.length) throw new Error('input graph contains a directed cycle');
  return levels;
}
