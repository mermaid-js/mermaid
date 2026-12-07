// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/packing/guard.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/packing/guard.go (d2 411e9ce52):
// `allEdgesHaveCompleteRoutesGuarded`.
//
// Bin packing relies on all edges being routed or none. Once routes exist, connected parts
// move as rigid bodies and a routed container's geometry constrains the packing; a partly
// routed graph taken for an unrouted one would skip both protections and keep the complete
// routes. The graph's edge list and every affected node's must also agree, or a route missing
// from one of them could be detached or cut by a move or a container shrink. A self-loop is
// once in both.

import type { Point } from '../geo/point.ts';
import { InvariantError } from '../invariant/errors.ts';
import type { Edge } from '../layoutgraph/edge.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { allDescendantNodesWithWorkGuard } from '../layoutgraph/graph-placement.ts';
import type { Node } from '../layoutgraph/node.ts';
import type { WorkGuard } from '../limits/work.ts';

/** What `allEdgesHaveCompleteRoutesGuarded` returns besides its error. */
export interface RouteInventory {
  /** Every edge has a route. */
  edgesPlaced: boolean;
  /** The routed edges at the root, in graph order (Go's `incidentEdges`). */
  incidentEdges: Edge[];
}

/** The nodes the pack of `root` can move: `root` and every descendant, each once. */
function affectedNodes(graph: Graph, root: Node | undefined, guard: WorkGuard): Node[] {
  const descendants =
    root === undefined ? graph.nodes : allDescendantNodesWithWorkGuard(graph, root, true, guard);
  const nodes = root === undefined ? [...descendants] : [root, ...descendants];
  const seen = new Set<Node | undefined>();
  for (const node of nodes as readonly (Node | undefined)[]) {
    guard.step();
    if (node?.graph !== graph) {
      throw new InvariantError('BinPack affected-node inventory is malformed');
    }
    if (seen.has(node)) {
      throw new InvariantError(`BinPack affected-node inventory repeats node ${String(node.id)}`);
    }
    seen.add(node);
  }
  return nodes;
}

/** The edges each affected node should list, as the graph's edge list has them. */
interface Expected {
  edges: Map<Node, Map<Edge, number>>;
  totals: Map<Node, number>;
}

function expectEdge(expected: Expected, node: Node, edge: Edge): boolean {
  const counts = expected.edges.get(node);
  if (counts === undefined) return false;
  counts.set(edge, (counts.get(edge) ?? 0) + 1);
  expected.totals.set(node, (expected.totals.get(node) ?? 0) + 1);
  return true;
}

/** Part of Go's graph edge scan: an edge with both ends in this graph, counted at its ends. */
function checkGraphEdge(graph: Graph, edge: Edge | undefined, index: number): Edge {
  if (edge === undefined) throw new InvariantError(`BinPack found a nil edge at index ${index}`);
  const id = String(edge.id);
  if (
    (edge.from as Node | undefined) === undefined ||
    (edge.to as Node | undefined) === undefined
  ) {
    throw new InvariantError(`BinPack edge ${id} has a nil endpoint`);
  }
  if (edge.from.graph !== graph || edge.to.graph !== graph) {
    throw new InvariantError(`BinPack edge ${id} has an endpoint owned by another graph`);
  }
  return edge;
}

/** Part of Go's graph edge scan: whether the edge's route is complete, or none. */
function isRouted(edge: Edge, guard: WorkGuard): boolean {
  const points = edge.points as readonly (Point | undefined)[];
  if (points.length === 0) return false;
  const id = String(edge.id);
  if (points.length < 2) {
    throw new InvariantError(
      `BinPack edge ${id} has an incomplete route with ${points.length} point(s)`
    );
  }
  points.forEach((point, pointIndex) => {
    guard.step();
    if (point === undefined) {
      throw new InvariantError(`BinPack edge ${id} has a nil route point at index ${pointIndex}`);
    }
  });
  return true;
}

/** Go's scan of `graph.Edges`: the expected node inventories and the routed edges. */
function scanGraphEdges(
  graph: Graph,
  root: Node | undefined,
  expected: Expected,
  guard: WorkGuard
): { routed: number; incident: Edge[] } {
  const affectedEdges = new Set<Edge>();
  let routed = 0;
  const incident: Edge[] = [];
  (graph.edges as readonly (Edge | undefined)[]).forEach((candidate, index) => {
    guard.step();
    const edge = checkGraphEdge(graph, candidate, index);
    let affectsRoot = expectEdge(expected, edge.from, edge);
    if (edge.to !== edge.from && expectEdge(expected, edge.to, edge)) affectsRoot = true;
    if (affectsRoot) {
      if (affectedEdges.has(edge)) {
        throw new InvariantError(
          `BinPack graph edge inventory repeats affected edge ${String(edge.id)}`
        );
      }
      affectedEdges.add(edge);
    }
    if (!isRouted(edge, guard)) return;
    routed++;
    if (root !== undefined && (edge.from === root || edge.to === root)) incident.push(edge);
  });
  return { routed, incident };
}

/** Go's check of one affected node's edge list against what the graph's list expects. */
function checkNodeEdges(node: Node, expected: Expected, guard: WorkGuard): void {
  const id = String(node.id);
  const actual = new Map<Edge, number>();
  const want = expected.edges.get(node);
  (node.edges as readonly (Edge | undefined)[]).forEach((edge, edgeIndex) => {
    guard.step();
    if (edge === undefined) {
      throw new InvariantError(
        `BinPack node ${id} edge inventory contains a nil edge at index ${edgeIndex}`
      );
    }
    if (edge.from !== node && edge.to !== node) {
      throw new InvariantError(
        `BinPack node ${id} edge inventory contains non-incident edge ${String(edge.id)}`
      );
    }
    const count = (actual.get(edge) ?? 0) + 1;
    actual.set(edge, count);
    const occurrences = want?.get(edge) ?? 0;
    if (count > occurrences) {
      throw new InvariantError(
        `BinPack node ${id} edge inventory has ${count} occurrence(s) of edge ${String(edge.id)}; graph requires ${occurrences}`
      );
    }
  });
  const total = expected.totals.get(node) ?? 0;
  if (node.edges.length !== total) {
    throw new InvariantError(
      `BinPack node ${id} edge inventory has ${node.edges.length} occurrence(s); graph requires ${total}`
    );
  }
}

/**
 * Go's `allEdgesHaveCompleteRoutesGuarded`: whether every edge of the graph is routed (none or
 * all may be), with the routed edges at `root`. Throws an `InvariantError` on a partly routed
 * graph, a malformed route, or edge lists that disagree.
 */
export function allEdgesHaveCompleteRoutesGuarded(
  graph: Graph,
  root: Node | undefined,
  guard: WorkGuard
): RouteInventory {
  const nodes = affectedNodes(graph, root, guard);
  const expected: Expected = { edges: new Map(), totals: new Map() };
  for (const node of nodes) expected.edges.set(node, new Map());
  const { routed, incident } = scanGraphEdges(graph, root, expected, guard);
  if (routed !== 0 && routed !== graph.edges.length) {
    throw new InvariantError(
      `BinPack graph is partially routed: ${routed} of ${graph.edges.length} edges have routes`
    );
  }
  for (const node of nodes) checkNodeEdges(node, expected, guard);
  if (routed === 0) return { edgesPlaced: false, incidentEdges: [] };
  return { edgesPlaced: true, incidentEdges: incident };
}
