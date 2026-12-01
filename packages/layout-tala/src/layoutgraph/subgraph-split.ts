// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/layoutgraph/graph.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/layoutgraph/graph.go and subgraph_access.go
// (d2 411e9ce52): `SplitOptions`, `SplitSubgraphs`, `splitSubgraphsWithOwnership`,
// `nodeGraphOwnershipJournal` with `restore`, `NodeGraphOwnershipJournal` with `Restore` and
// `OriginalGraph`, and `SplitSubgraphsTracked`.

import { MAX_ENGINE_NODES, MAX_ENGINE_WORK_UNITS, WorkGuard } from '../limits/work.ts';
import { addNodeUnchecked, newGraph } from './graph.ts';
import type { Graph } from './graph.ts';
import { copyEntitiesFrom } from './graph-placement.ts';
import type { Edge } from './edge.ts';
import type { Node } from './node.ts';
import { allReachableNodesContext } from './node-reachability.ts';
import type { WorkStepper } from './work.ts';
import { validateEngineGraph } from './topology-preflight.ts';

/** Go's `SplitOptions`: what besides edges makes two nodes one subgraph. */
export interface SplitOptions {
  includeContainers: boolean;
  includeNears: boolean;
  traverseTrees: boolean;
}

/**
 * Go's `NodeGraphOwnershipJournal`: the graph each node had before a split pointed it at its
 * subgraph. Nodes reached only through nears are in it too.
 */
export interface NodeGraphOwnershipJournal {
  readonly original: ReadonlyMap<Node, Graph | undefined>;
}

/** Go's `(NodeGraphOwnershipJournal).Restore`. */
export function restoreNodeGraphOwnershipJournal(journal: NodeGraphOwnershipJournal): void {
  for (const [node, graph] of journal.original) node.graph = graph;
}

/** Go's `(NodeGraphOwnershipJournal).OriginalGraph`: the captured graph, if `node` has one. */
export function originalGraph(
  journal: NodeGraphOwnershipJournal,
  node: Node
): { graph: Graph | undefined; captured: boolean } {
  return { graph: journal.original.get(node), captured: journal.original.has(node) };
}

/** The state of one split. */
interface Split {
  g: Graph;
  options: SplitOptions;
  guard: WorkStepper;
  originalGraphReferences: Map<Node, Graph | undefined>;
  added: Set<Node>;
  nodeToSubgraph: Map<Node, Graph>;
}

/** Go's `addReachable`: `startingNode`'s reach, not yet in a subgraph, into `subgraph`. */
function addReachable(s: Split, startingNode: Node, subgraph: Graph): void {
  const reachableNodes = allReachableNodesContext(startingNode, s.options, undefined, s.guard);
  for (const node of reachableNodes) {
    s.guard.step();
    if (s.added.has(node)) continue;
    if (!s.originalGraphReferences.has(node)) {
      if (s.originalGraphReferences.size >= MAX_ENGINE_NODES) {
        throw new Error(
          `TALA SplitSubgraphs unique node ownership exceeds limit ${MAX_ENGINE_NODES}`
        );
      }
      s.originalGraphReferences.set(node, node.graph);
    }
    addNodeUnchecked(subgraph, node);
    s.added.add(node);
    s.nodeToSubgraph.set(node, subgraph);
  }
}

function newSubgraph(g: Graph): Graph {
  const subgraph = newGraph();
  copyEntitiesFrom(subgraph, g);
  if (g.renderBudget !== undefined) subgraph.renderBudget = g.renderBudget;
  return subgraph;
}

/** The subgraphs: first all pinned nodes' reach (placed at 0,0 when combined), then the rest. */
function collectSubgraphs(s: Split): Graph[] {
  const graphs: Graph[] = [];
  const fixedNodes: Node[] = [];
  for (const node of s.g.nodes) {
    s.guard.step();
    if (node.fixedTopLeft !== undefined) fixedNodes.push(node);
  }
  if (fixedNodes.length > 0) {
    const subgraph = newSubgraph(s.g);
    for (const startingNode of fixedNodes) addReachable(s, startingNode, subgraph);
    graphs.push(subgraph);
  }
  for (const startingNode of s.g.nodes) {
    s.guard.step();
    if (s.added.has(startingNode)) continue;
    const subgraph = newSubgraph(s.g);
    addReachable(s, startingNode, subgraph);
    graphs.push(subgraph);
  }
  return graphs;
}

/**
 * Each edge once, in the graph's order, into its ends' subgraphs (both, in the rare case a
 * walk left one end in another subgraph).
 */
function distributeEdges(s: Split): void {
  const seenEdges = new Map<Graph, Set<Edge>>();
  const appendEdge = (graph: Graph, edge: Edge): void => {
    let graphEdges = seenEdges.get(graph);
    if (graphEdges === undefined) {
      graphEdges = new Set();
      seenEdges.set(graph, graphEdges);
    }
    if (graphEdges.has(edge)) return;
    graphEdges.add(edge);
    graph.edges.push(edge);
  };
  for (const edge of s.g.edges) {
    s.guard.step();
    const fromGraph = s.nodeToSubgraph.get(edge.from);
    const toGraph = s.nodeToSubgraph.get(edge.to);
    if (fromGraph !== undefined) appendEdge(fromGraph, edge);
    if (toGraph !== undefined && toGraph !== fromGraph) appendEdge(toGraph, edge);
  }
}

/**
 * Go's `(*Graph).splitSubgraphsWithOwnership`: the graph split into sets of mutually reachable
 * nodes. Each node's `graph` becomes its subgraph; on a throw every captured node gets its
 * graph back. Without `sharedGuard`, the split charges a guard of its own.
 */
export function splitSubgraphsWithOwnership(
  g: Graph,
  options: SplitOptions,
  sharedGuard: WorkStepper | undefined
): { graphs: Graph[]; journal: NodeGraphOwnershipJournal } {
  if (sharedGuard === undefined) validateEngineGraph('SplitSubgraphs', g);
  const guard =
    sharedGuard ?? new WorkGuard('SplitSubgraphs', MAX_ENGINE_WORK_UNITS, g.renderBudget);
  const originalGraphReferences = new Map<Node, Graph | undefined>();
  for (const node of g.nodes) {
    guard.step();
    originalGraphReferences.set(node, node.graph);
  }
  let complete = false;
  try {
    const s: Split = {
      g,
      options,
      guard,
      originalGraphReferences,
      added: new Set(),
      nodeToSubgraph: new Map(),
    };
    const graphs = g.nodes.length === 0 ? [] : collectSubgraphs(s);
    if (g.nodes.length > 0) distributeEdges(s);
    complete = true;
    return { graphs, journal: { original: originalGraphReferences } };
  } finally {
    if (!complete) {
      for (const [node, graph] of originalGraphReferences) node.graph = graph;
    }
  }
}

/** Go's `(*Graph).SplitSubgraphs`. */
export function splitSubgraphs(g: Graph, options: SplitOptions): Graph[] {
  return splitSubgraphsWithOwnership(g, options, undefined).graphs;
}

/**
 * Go's `(*Graph).SplitSubgraphsTracked`: the split and the journal a caller needs to put the
 * owners back after a larger atomic operation. `work` is the caller's shared budget.
 */
export function splitSubgraphsTracked(
  g: Graph,
  options: SplitOptions,
  work: WorkStepper | undefined
): { graphs: Graph[]; journal: NodeGraphOwnershipJournal } {
  return splitSubgraphsWithOwnership(g, options, work);
}
