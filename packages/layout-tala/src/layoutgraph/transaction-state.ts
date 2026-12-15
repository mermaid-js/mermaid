// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/layoutgraph/transaction.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/layoutgraph/transaction.go (d2 411e9ce52):
// `GraphState` and its capture (`updateContext`), `hasOriginalNodeOrder` and
// `geometryChangedAt`; `NewGraphStateSnapshot`, `UpdateWithWorkGuard`, `ChargeTopologySnapshot`
// and `OwnedNodes` of hierarchy_access.go and `TracksNode` of tree_access.go.
//
// Go recycles states (`spareGraphStates`) and walk stacks (`recordStackPool`); the port makes
// new ones, so nothing is kept between transactions or runs.

import type { Orientation } from '../geo/orientation.ts';
import type { WorkGuard } from '../limits/work.ts';
import { MAX_ENGINE_EDGES, MAX_ENGINE_NODES } from '../limits/work.ts';
import type { Cluster, ClusterArrangement } from './cluster.ts';
import type { Edge } from './edge.ts';
import type { ExistingOverlapSet } from './existing-overlaps.ts';
import type { Graph } from './graph.ts';
import type { Node } from './node.ts';
import { geometryChangedFrom, snapshotGeometry, SnapshotSlots } from './snapshot-slots.ts';
import type { GeometrySnapshot } from './snapshot-slots.ts';
import {
  captureEdgeGeometry,
  captureRuntimeState,
  chargeRuntimeState,
} from './transaction-snapshot.ts';
import type { EdgeSnapshot, TopologySnapshot } from './transaction-snapshot.ts';
import type { Tree } from './tree.ts';

/** Go's `clusterStateSnapshot`: a cluster's arrangement policy. */
export interface ClusterStateSnapshot {
  cluster: Cluster;
  arrangement: ClusterArrangement;
  desired: ClusterArrangement;
  padding: number;
}

/**
 * Go's `GraphState`: a transaction's rollback point. A geometry state holds every recorded
 * node's geometry, the clusters' policies, the trees' orientations and, with
 * `captureEdgeRoutes`, the routes; a topology state (`captureTopology`) holds every object a
 * topology operation may change.
 */
export interface GraphState {
  /** The distinct nodes, in recording order, with their geometry at capture. */
  slots: SnapshotSlots;
  /** Changes with every capture into this state. */
  captureId: number;
  /** The geometry of `originalNodes[i]` at capture. */
  originalGeometry: GeometrySnapshot[];
  /** The graph's node list at capture, and the array object it was. */
  originalNodes: Node[];
  originalNodesRef: Node[];
  hasFixedTopLeft: boolean;
  clusterStates: ClusterStateSnapshot[];
  edgeGeometry: Map<Edge, EdgeSnapshot> | undefined;
  treeOrientations: { tree: Tree; orientation: Orientation }[];
  /** The overlaps the transaction was made with, which a commit allows to stay. */
  existingOverlaps: ExistingOverlapSet | undefined;
  captureTopology: boolean;
  captureEdgeRoutes: boolean;
  /** A topology update charges its capture without taking it (`ChargeTopologySnapshot`). */
  chargeOnly: boolean;
  /** With `chargeOnly`, the traversal's nodes. */
  trackedNodes: Set<Node> | undefined;
  topology: TopologySnapshot | undefined;
}

/** Go's `GraphStateSnapshotOptions`. */
export interface GraphStateSnapshotOptions {
  captureTopology?: boolean;
  captureEdgeRoutes?: boolean;
}

/** Go's `NewGraphStateSnapshot` (and `&GraphState{}`): an empty state. */
export function newGraphStateSnapshot(options: GraphStateSnapshotOptions = {}): GraphState {
  return {
    slots: new SnapshotSlots(),
    captureId: 0,
    originalGeometry: [],
    originalNodes: [],
    originalNodesRef: [],
    hasFixedTopLeft: false,
    clusterStates: [],
    edgeGeometry: undefined,
    treeOrientations: [],
    existingOverlaps: undefined,
    captureTopology: options.captureTopology === true,
    captureEdgeRoutes: options.captureEdgeRoutes === true,
    chargeOnly: false,
    trackedNodes: undefined,
    topology: undefined,
  };
}

function checkLimits(graph: Graph): void {
  if (graph.nodes.length > MAX_ENGINE_NODES) {
    throw new Error(`TALA transaction node count exceeds limit ${MAX_ENGINE_NODES}`);
  }
  if (graph.edges.length > MAX_ENGINE_EDGES) {
    throw new Error(`TALA transaction edge count exceeds limit ${MAX_ENGINE_EDGES}`);
  }
  const collections: [string, number][] = [
    ['container', graph.containers.size],
    ['cluster', graph.clusters.size],
    ['sequence', graph.sequences.size],
    ['tree', graph.trees.size],
    ['node-tree', graph.nodeToTree.size],
    ['hub', graph.hubs.size],
    ['direction', graph.directions.size],
    ['sibling', graph.commonUncleSiblings?.size ?? 0],
  ];
  for (const [name, count] of collections) {
    if (count > MAX_ENGINE_NODES + 1) {
      throw new Error(`TALA transaction ${name} map exceeds limit ${MAX_ENGINE_NODES + 1}`);
    }
  }
}

/** The node walks of `updateContext`: each node once, one unit per node and per child. */
class Recorder {
  private readonly state: GraphState;
  private readonly graph: Graph;
  private readonly guard: WorkGuard;

  constructor(state: GraphState, graph: Graph, guard: WorkGuard) {
    this.state = state;
    this.graph = graph;
    this.guard = guard;
  }

  private recordNode(node: Node | undefined): boolean {
    const slots = this.state.slots;
    if (node === undefined || slots.recordedDuringCapture(node)) return false;
    if (slots.size() >= MAX_ENGINE_NODES) {
      throw new Error(`TALA transaction unique node snapshot exceeds limit ${MAX_ENGINE_NODES}`);
    }
    this.guard.step();
    slots.add(node);
    this.state.hasFixedTopLeft ||= node.fixedTopLeft !== undefined;
    return true;
  }

  /** Go's `recordDescendants`: `root` and its containers' children, depth first. */
  descendants(root: Node | undefined): void {
    const stack = [root];
    while (stack.length > 0) {
      const node = stack.pop();
      if (!this.recordNode(node)) continue;
      const children = this.graph.containers.get(node) ?? [];
      if (children.length !== 0) this.guard.add(children.length);
      for (const child of children) stack.push(child);
    }
  }

  /** Every node the graph reaches: its list, its containers, clusters and sequences. */
  all(): void {
    const { graph, guard, state } = this;
    for (const node of graph.nodes) this.descendants(node);
    // Some speculative subgraphs keep descendants outside the node list.
    for (const [container, children] of graph.containers) {
      guard.step();
      this.descendants(container);
      for (const child of children) this.descendants(child);
    }
    for (const cluster of graph.clusters.values()) {
      guard.step();
      state.clusterStates.push({
        cluster,
        arrangement: cluster.arrangement,
        desired: cluster.desiredArrangement,
        padding: cluster.padding,
      });
      this.descendants(cluster.vessel);
      this.descendants(cluster.container);
      for (const node of cluster.nodes) this.descendants(node);
    }
    for (const sequence of graph.sequences.values()) {
      guard.step();
      this.descendants(sequence.vessel);
      this.descendants(sequence.container);
      for (const node of sequence.nodes) this.descendants(node);
    }
  }
}

function captureTreeOrientations(state: GraphState, graph: Graph, guard: WorkGuard): void {
  state.treeOrientations = [];
  for (const tree of graph.nodeToTree.values()) {
    guard.step();
    state.treeOrientations.push({ tree, orientation: tree.orientation });
  }
}

/**
 * Go's `(*GraphState).updateContext` (exported as `UpdateWithWorkGuard`): captures `graph`
 * into `state`, charging `guard`.
 */
export function updateGraphState(state: GraphState, graph: Graph, guard: WorkGuard): void {
  checkLimits(graph);
  state.slots.reset();
  state.captureId++;
  state.hasFixedTopLeft = false;
  state.clusterStates = [];
  state.originalNodesRef = graph.nodes;
  state.originalNodes = [...graph.nodes];
  state.originalGeometry = graph.nodes.map(snapshotGeometry);
  new Recorder(state, graph, guard).all();
  if (state.captureTopology && state.chargeOnly) {
    state.trackedNodes = chargeRuntimeState(graph, guard);
  } else if (state.captureTopology) {
    state.topology = captureRuntimeState(graph, guard);
  } else {
    state.edgeGeometry = state.captureEdgeRoutes
      ? captureEdgeGeometry(
          graph,
          state.slots.entries.map((entry) => entry.node),
          guard
        )
      : undefined;
    captureTreeOrientations(state, graph, guard);
  }
}

/** Go's `(*GraphState).hasOriginalNodeOrder`: the node list is as it was at capture. */
export function hasOriginalNodeOrder(state: GraphState, graph: Graph): boolean {
  if (state.originalNodes.length !== graph.nodes.length) return false;
  return graph.nodes.every((node, i) => state.originalNodes[i] === node);
}

/**
 * Go's `(*GraphState).geometryChangedAt`: `node`, which is `originalNodes[index]` while the
 * order holds, has another geometry than at capture.
 */
export function geometryChangedAt(state: GraphState, index: number, node: Node): boolean {
  const original = state.originalGeometry[index];
  return original === undefined || geometryChangedFrom(original, node);
}

/**
 * Go's `ChargeTopologySnapshot`: charges what a topology snapshot of `graph` charges, captures
 * nothing, and says whether the snapshot would track `node`.
 */
export function chargeTopologySnapshot(
  graph: Graph,
  guard: WorkGuard,
  node: Node | undefined
): boolean {
  const state = newGraphStateSnapshot({ captureTopology: true });
  state.chargeOnly = true;
  updateGraphState(state, graph, guard);
  return tracksNode(state, node);
}

/** Go's `(*GraphState).TracksNode`: a topology snapshot holds `node`. */
export function tracksNode(state: GraphState, node: Node | undefined): boolean {
  // Go's nil node, the root, is never tracked.
  if (node === undefined) return false;
  if (state.chargeOnly) return state.trackedNodes?.has(node) === true;
  return state.topology?.nodes.has(node) === true;
}

/**
 * Go's `(*GraphState).OwnedNodes`: the graph's nodes and every node of the topology snapshot
 * that belongs to the graph; one unit per node visited.
 */
export function ownedNodes(state: GraphState, graph: Graph, guard: WorkGuard): Set<Node> {
  const owned = new Set<Node>();
  for (const node of graph.nodes) {
    guard.step();
    owned.add(node);
  }
  for (const node of state.topology?.nodes.keys() ?? []) {
    guard.step();
    if (node.graph === graph) owned.add(node);
  }
  return owned;
}
