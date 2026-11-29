// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/grouping/cluster_discovery.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/grouping/cluster_discovery.go (d2 411e9ce52):
// `clusterEdgeSignature` with `add`, `arrowTypeCount` and `matches`, `arrowheadSetsEqual`,
// `clusterDiscoveryInfo`, `clusterDiscoveryIndex` with `sequenceOriginal`, `refreshNeighbors`
// and `refreshAfterClusterAbduction`, `clusterIsDescendantOfGuarded`,
// `clusterHasLeakyEdgeGuarded`, `buildClusterDiscoveryIndex` and `clusterIncidentEdges`.

import { isDirected } from '../layoutgraph/edge-arrows.ts';
import type { Arrowhead } from '../layoutgraph/edge-style.ts';
import { isLoop } from '../layoutgraph/edge.ts';
import type { Edge } from '../layoutgraph/edge.ts';
import { isSequenceVessel } from '../layoutgraph/graph-costs.ts';
import { allDescendantNodesWithWorkGuard, isTreeSentinel } from '../layoutgraph/graph-placement.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { adjacent, isContainerNode, isTable } from '../layoutgraph/node-geometry.ts';
import { isBidirectional, isUndirected } from '../layoutgraph/node-placement-access.ts';
import type { Node } from '../layoutgraph/node.ts';
import type { Cluster } from '../layoutgraph/cluster.ts';
import type { Sequence } from '../layoutgraph/sequence.ts';
import { MAX_ENGINE_NODES } from '../limits/work.ts';
import type { WorkGuard } from '../limits/work.ts';
import { sortFunc } from '../xsort/xsort.ts';

/** Go's `clusterEdgeSignature`: how a node's edges meet it. */
export interface ClusterEdgeSignature {
  from: number;
  to: number;
  bidirectional: number;
  undirected: number;
  directed: number;
  fromArrowheads: Set<Arrowhead>;
  toArrowheads: Set<Arrowhead>;
}

function newSignature(): ClusterEdgeSignature {
  return {
    from: 0,
    to: 0,
    bidirectional: 0,
    undirected: 0,
    directed: 0,
    fromArrowheads: new Set(),
    toArrowheads: new Set(),
  };
}

/** Go's `(*clusterEdgeSignature).add`. */
export function addToSignature(signature: ClusterEdgeSignature, node: Node, edge: Edge): void {
  if (edge.from === node) signature.from++;
  if (edge.to === node) signature.to++;
  if (isBidirectional(edge)) signature.bidirectional++;
  else if (isUndirected(edge)) signature.undirected++;
  else if (isDirected(edge)) signature.directed++;
  if (edge.from === node) {
    signature.fromArrowheads.add(edge.sourceArrowhead);
    signature.toArrowheads.add(edge.targetArrowhead);
  } else {
    signature.fromArrowheads.add(edge.targetArrowhead);
    signature.toArrowheads.add(edge.sourceArrowhead);
  }
}

/** Go's `arrowTypeCount`: how many of the three kinds of edge the node has. */
function arrowTypeCount(signature: ClusterEdgeSignature): number {
  return (
    (signature.directed > 0 ? 1 : 0) +
    (signature.bidirectional > 0 ? 1 : 0) +
    (signature.undirected > 0 ? 1 : 0)
  );
}

/** Go's `arrowheadSetsEqual`. */
function arrowheadSetsEqual(first: ReadonlySet<Arrowhead>, second: ReadonlySet<Arrowhead>) {
  if (first.size !== second.size) return false;
  for (const arrowhead of first) {
    if (!second.has(arrowhead)) return false;
  }
  return true;
}

/** Go's `(clusterEdgeSignature).matches`. */
export function signaturesMatch(a: ClusterEdgeSignature, b: ClusterEdgeSignature): boolean {
  return (
    a.from === b.from &&
    a.to === b.to &&
    a.bidirectional === b.bidirectional &&
    a.undirected === b.undirected &&
    arrowTypeCount(a) <= 1 &&
    arrowTypeCount(b) <= 1 &&
    arrowheadSetsEqual(a.fromArrowheads, b.fromArrowheads) &&
    arrowheadSetsEqual(a.toArrowheads, b.toArrowheads)
  );
}

/** Go's `clusterDiscoveryInfo`: what cluster discovery knows of one node. */
export interface ClusterDiscoveryInfo {
  neighbors: (Node | undefined)[];
  neighborSet: Set<Node | undefined>;
  edges: Edge[];
  edgeSignature: ClusterEdgeSignature;
  estimatedWidth: number;
  estimatedHeight: number;
  noClustering: boolean;
  toTableColumn: boolean;
}

/** Go's `clusterDiscoveryIndex`. */
export class ClusterDiscoveryIndex {
  readonly infos = new Map<Node, ClusterDiscoveryInfo>();
  readonly edgeOrder = new Map<Edge, number>();
  readonly edgeNodes = new Map<Edge, Node[]>();
  readonly sequenceEdges = new Map<Sequence, Map<Edge, Node | undefined>>();

  /** Go's `sequenceOriginal`: the step a sequence's vessel stands in for at `edge`. */
  sequenceOriginal(sequence: Sequence, edge: Edge, guard: WorkGuard): Node | undefined {
    let byEdge = this.sequenceEdges.get(sequence);
    if (byEdge === undefined) {
      byEdge = new Map();
      for (const abduction of sequence.edgeAbductions) {
        guard.step();
        // The first abduction of an edge at the vessel names its step.
        let original: Node | undefined;
        if (abduction.currentFrom === sequence.vessel) original = abduction.originallyFrom;
        else if (abduction.currentTo === sequence.vessel) original = abduction.originallyTo;
        else continue;
        if (!byEdge.has(abduction.edge)) byEdge.set(abduction.edge, original);
      }
      this.sequenceEdges.set(sequence, byEdge);
    }
    return byEdge.get(edge);
  }

  /**
   * Go's `refreshNeighbors`: the node's distinct neighbours, a sequence vessel read as the step
   * it stands in for.
   */
  refreshNeighbors(g: Graph, node: Node, guard: WorkGuard): void {
    const info = this.infos.get(node);
    if (info === undefined) throw new Error('TALA AddClusters cannot find node discovery index');
    const neighbors: (Node | undefined)[] = [];
    const neighborSet = new Set<Node | undefined>();
    for (const edge of node.edges) {
      guard.step();
      let other: Node | undefined = adjacent(node, edge);
      const sequence = g.sequences.get(other);
      if (sequence !== undefined) other = this.sequenceOriginal(sequence, edge, guard);
      if (!neighborSet.has(other)) {
        neighborSet.add(other);
        neighbors.push(other);
      }
    }
    info.neighbors = neighbors;
    info.neighborSet = neighborSet;
  }

  /**
   * Go's `refreshAfterClusterAbduction`: the neighbours of every node an abducted edge touches.
   * `clusterIncidentEdges` returns graph-edge order; it and the original candidate-node
   * discovery order are kept.
   */
  refreshAfterClusterAbduction(g: Graph, cluster: Cluster, edges: Edge[], guard: WorkGuard): void {
    const affected: Node[] = [];
    const seen = new Set<Node>();
    for (const edge of edges) {
      for (const node of this.edgeNodes.get(edge) ?? []) {
        guard.step();
        if (node === cluster.vessel || !this.infos.has(node) || seen.has(node)) continue;
        seen.add(node);
        affected.push(node);
      }
    }
    for (const node of affected) this.refreshNeighbors(g, node, guard);
  }
}

/** Go's `clusterIsDescendantOfGuarded`: `ancestor` holds `descendant`, through vessels too. */
export function clusterIsDescendantOfGuarded(
  descendant: Node | undefined,
  ancestor: Node | undefined,
  guard: WorkGuard
): boolean {
  const seen = new Set<Node>();
  let current = descendant;
  for (;;) {
    guard.step();
    if (ancestor === current) return true;
    if (current === undefined) return false;
    if (seen.has(current)) throw new Error('TALA AddClusters found a cycle in node ancestry');
    if (seen.size >= MAX_ENGINE_NODES)
      throw new Error('TALA AddClusters ancestry exceeds node limit');
    seen.add(current);
    if (current.container !== undefined) current = current.container;
    else if (current.cluster !== undefined) current = current.cluster.vessel;
    else if (current.sequence !== undefined) current = current.sequence.vessel;
    else return ancestor === undefined;
  }
}

/** Go's `clusterHasLeakyEdgeGuarded`: an edge leaves the container from inside it. */
function clusterHasLeakyEdgeGuarded(g: Graph, node: Node, guard: WorkGuard): boolean {
  if (!isContainerNode(node)) return false;
  for (const descendant of allDescendantNodesWithWorkGuard(g, node, true, guard)) {
    guard.step();
    for (const edge of descendant.edges) {
      guard.step();
      if (!clusterIsDescendantOfGuarded(adjacent(descendant, edge), node, guard)) return true;
    }
  }
  return false;
}

/** The nodes `buildClusterDiscoveryIndex` indexes: each container, then its children. */
function orderedDiscoveryNodes(g: Graph, containerOrder: readonly Node[], guard: WorkGuard) {
  const ordered: Node[] = [];
  const seen = new Set<Node>();
  const add = (node: Node): void => {
    guard.step();
    if (seen.has(node)) return;
    if (seen.size >= MAX_ENGINE_NODES) {
      throw new Error(`TALA AddClusters unique node count exceeds limit ${MAX_ENGINE_NODES}`);
    }
    seen.add(node);
    ordered.push(node);
  };
  for (const container of containerOrder) {
    add(container);
    for (const child of g.containers.get(container) ?? []) add(child);
  }
  for (const child of g.containers.get(undefined) ?? []) add(child);
  return ordered;
}

/** One node's edge scan of `buildClusterDiscoveryIndex`. */
function indexNode(index: ClusterDiscoveryIndex, g: Graph, node: Node, guard: WorkGuard): void {
  const info = index.infos.get(node) as ClusterDiscoveryInfo;
  let hasLoop = false;
  for (const edge of node.edges) {
    guard.step();
    const nodes = index.edgeNodes.get(edge);
    if (nodes === undefined) index.edgeNodes.set(edge, [node]);
    else nodes.push(node);
    if (isLoop(edge)) hasLoop = true;
    if (edge.fromTableColumnIndex !== undefined || edge.toTableColumnIndex !== undefined) {
      info.toTableColumn = true;
    }
  }
  index.refreshNeighbors(g, node, guard);
  const leaky = clusterHasLeakyEdgeGuarded(g, node, guard);
  info.noClustering =
    isTreeSentinel(g, node) ||
    node.isClusterVessel ||
    isSequenceVessel(g, node) ||
    isTable(node) ||
    node.hierarchy !== undefined ||
    node.fixedTopLeft !== undefined ||
    leaky ||
    hasLoop;
}

/** Go's `buildClusterDiscoveryIndex`. */
export function buildClusterDiscoveryIndex(
  g: Graph,
  containerOrder: readonly Node[],
  guard: WorkGuard
): ClusterDiscoveryIndex {
  const orderedNodes = orderedDiscoveryNodes(g, containerOrder, guard);
  const index = new ClusterDiscoveryIndex();
  for (const node of orderedNodes) {
    index.infos.set(node, {
      neighbors: [],
      neighborSet: new Set(),
      edges: [],
      edgeSignature: newSignature(),
      estimatedWidth: node.width,
      estimatedHeight: node.height,
      noClustering: false,
      toTableColumn: false,
    });
  }
  for (const node of orderedNodes) indexNode(index, g, node, guard);
  for (let edgeIndex = 0; edgeIndex < g.edges.length; edgeIndex++) {
    guard.step();
    const edge = g.edges[edgeIndex] as Edge;
    if (!index.edgeOrder.has(edge)) index.edgeOrder.set(edge, edgeIndex);
    const fromInfo = index.infos.get(edge.from);
    if (fromInfo !== undefined) {
      fromInfo.edges.push(edge);
      addToSignature(fromInfo.edgeSignature, edge.from, edge);
    }
    if (edge.to !== edge.from) {
      const toInfo = index.infos.get(edge.to);
      if (toInfo !== undefined) {
        toInfo.edges.push(edge);
        addToSignature(toInfo.edgeSignature, edge.to, edge);
      }
    }
  }
  return index;
}

/** Go's `clusterIncidentEdges`: the members' edges, once each, in graph-edge order. */
export function clusterIncidentEdges(
  cluster: Cluster,
  infos: ReadonlyMap<Node, ClusterDiscoveryInfo>,
  edgeOrder: ReadonlyMap<Edge, number>,
  guard: WorkGuard
): Edge[] {
  const unique = new Set<Edge>();
  for (const node of cluster.nodes) {
    guard.step();
    const info = infos.get(node);
    if (info === undefined) throw new Error('TALA AddClusters cannot find cluster member index');
    for (const edge of info.edges) {
      guard.step();
      unique.add(edge);
    }
  }
  const edges = [...unique];
  for (let width = 1; width < edges.length; width *= 2) {
    guard.add(edges.length);
    if (width > edges.length / 2) break;
  }
  // Go's map read gives 0 for an edge without an order.
  sortFunc(edges, (a, b) => Math.sign((edgeOrder.get(a) ?? 0) - (edgeOrder.get(b) ?? 0)));
  return edges;
}
