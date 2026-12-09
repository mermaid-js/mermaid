// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/layoutgraph/graph.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/layoutgraph/graph.go (d2 411e9ce52): the
// graph record, `NewGraph`, `Direction`, `AddNodeUnchecked`, `AddNodeToContainer`,
// `AddNewNodeToContainer`, `Connect` and `containerRDFSOrderContext`; `ClusterOrder`,
// `TreeOrder` and `SequenceOrder` from layout.go, `HubOrder` from hub_spoke.go and
// `ResetPlacementCosts` from placement_cost.go. Everything else on Go's graph (overlap checks,
// transactions, packing, cell size) comes with the stage tickets that call it.

import { Orientation } from '../geo/orientation.ts';
import type { RenderWorkBudget } from '../limits/work.ts';
import type { Cluster } from './cluster.ts';
import { newEdge } from './edge.ts';
import type { Edge } from './edge.ts';
import { addEdgeToNode, sortNodesById } from './node.ts';
import type { Node } from './node.ts';
import type { Sequence } from './sequence.ts';
import type { Tree } from './tree.ts';
import type { WorkStepper } from './work.ts';

/**
 * Go's `layoutgraph.Graph`. The maps are keyed by node, as in Go; the root (Go's `nil` node)
 * is the key `undefined`. A JavaScript `Map` iterates in insertion order, which is one of the
 * orders Go's random map iteration allows, so a loop over a map is ported as it is. Where Go
 * sorts first (`ClusterOrder` and the like), the port sorts too.
 *
 * Go's mutex around the three costs is gone: one run owns its graph (seeds run one after
 * another). Go's per-graph scratch (`commitScratchFree`, `spareGraphStates`, `prefilter` and
 * the rest) is added by the ticket that ports the code using it, as fields of the graph or of
 * the run, never as module state.
 */
export interface Graph {
  /** The root is a hierarchy (Go keeps it here because the root has no node). */
  isRootHierarchy: boolean;
  nodes: Node[];
  edges: Edge[];
  cellSize: number;
  /** Go's unexported `crossingCost`, `turnCost` and `nonCenterPortCost`, set by routing. */
  crossingCost: number;
  turnCost: number;
  nonCenterPortCost: number;
  /** The children of each container; the key `undefined` holds the top level. */
  containers: Map<Node | undefined, Node[]>;
  /** Each cluster by its vessel. */
  clusters: Map<Node, Cluster>;
  /** The trees pruned from each node (their root sentinel). */
  trees: Map<Node | undefined, Tree[]>;
  nodeToTree: Map<Node, Tree>;
  hubs: Map<Node, Node[]>;
  /** Each sequence by its vessel. */
  sequences: Map<Node, Sequence>;
  /** The direction edges run in inside each container; the key `undefined` is the root. */
  directions: Map<Node | undefined, Orientation>;
  commonUncleSiblings: Map<Node, Node[]> | undefined;
  /** Go's unexported `edgeLengthCache`, keyed by a uint64 state hash. */
  edgeLengthCache: Map<bigint, number>;
  /** Render-wide deterministic work budget shared across all guards of one render (D851). */
  renderBudget?: RenderWorkBudget;
}

/** Go's `NewGraph`. */
export function newGraph(): Graph {
  return {
    isRootHierarchy: false,
    nodes: [],
    edges: [],
    cellSize: 0,
    crossingCost: 0,
    turnCost: 0,
    nonCenterPortCost: 0,
    containers: new Map(),
    clusters: new Map(),
    trees: new Map(),
    nodeToTree: new Map(),
    hubs: new Map(),
    sequences: new Map(),
    directions: new Map(),
    commonUncleSiblings: undefined,
    edgeLengthCache: new Map(),
  };
}

/** Go's `(*Graph).Direction`: the direction of `container`, or `NONE`. */
export function direction(graph: Graph, container: Node | undefined): Orientation {
  return graph.directions.get(container) ?? Orientation.NONE;
}

/** Go's `(*Graph).AddNodeUnchecked`. */
export function addNodeUnchecked(graph: Graph, node: Node): void {
  graph.nodes.push(node);
  node.graph = graph;
}

/** Go's `(*Graph).AddNodeToContainer`; `container` unset is the top level. */
export function addNodeToContainer(graph: Graph, container: Node | undefined, node: Node): void {
  const children = graph.containers.get(container);
  if (children === undefined) graph.containers.set(container, [node]);
  else children.push(node);
  node.container = container;
  if (container !== undefined) container.isContainer = true;
}

/** Go's `(*Graph).AddNewNodeToContainer`. */
export function addNewNodeToContainer(graph: Graph, container: Node | undefined, node: Node): void {
  addNodeUnchecked(graph, node);
  addNodeToContainer(graph, container, node);
}

/** Go's `(*Graph).Connect`: a new edge from `a` to `b`, joined to both and to the graph. */
export function connect(graph: Graph, a: Node, b: Node): Edge {
  const edge = newEdge(a, b);
  graph.edges.push(edge);
  addEdgeToNode(a, edge);
  if (a !== b) addEdgeToNode(b, edge);
  return edge;
}

/**
 * Go's `(*Graph).containerRDFSOrderContext` (and `containerRDFSOrder`, with `UNBOUNDED_WORK`):
 * the containers under `root` from the innermost out, each after its descendants, children
 * taken last to first. A cluster vessel's member containers count as children.
 */
export function containerRdfsOrder(
  graph: Graph,
  root: Node | undefined,
  guard: WorkStepper
): Node[] {
  const order: Node[] = [];
  if (root !== undefined && !root.isContainer) return order;
  const children = graph.containers.get(root) ?? [];
  for (let i = children.length - 1; i >= 0; i--) {
    const child = children[i] as Node;
    guard.step();
    if (child.isContainer) {
      order.push(...containerRdfsOrder(graph, child, guard), child);
    } else if (child.isClusterVessel) {
      pushMemberContainers(graph, graph.clusters.get(child)?.nodes ?? [], guard, order);
    }
  }
  return order;
}

function pushMemberContainers(
  graph: Graph,
  members: readonly Node[],
  guard: WorkStepper,
  order: Node[]
): void {
  for (let i = members.length - 1; i >= 0; i--) {
    const member = members[i] as Node;
    guard.step();
    if (member.isContainer) order.push(...containerRdfsOrder(graph, member, guard), member);
  }
}

function sortedKeys(map: ReadonlyMap<Node | undefined, unknown>): (Node | undefined)[] {
  const order = [...map.keys()];
  sortNodesById(order);
  return order;
}

/** Go's `(*Graph).ClusterOrder`: the cluster vessels by id. */
export function clusterOrder(graph: Graph): Node[] {
  return sortedKeys(graph.clusters) as Node[];
}

/** Go's `(*Graph).SequenceOrder`: the sequence vessels by id. */
export function sequenceOrder(graph: Graph): Node[] {
  return sortedKeys(graph.sequences) as Node[];
}

/** Go's `(*Graph).HubOrder`: the hubs by id. */
export function hubOrder(graph: Graph): Node[] {
  return sortedKeys(graph.hubs) as Node[];
}

/** Go's `(*Graph).TreeOrder`: the tree sentinels by id; the root (`undefined`) is id 0. */
export function treeOrder(graph: Graph): (Node | undefined)[] {
  return sortedKeys(graph.trees);
}

/** Go's `(*Graph).ResetPlacementCosts`: clears the costs that routes gave the graph. */
export function resetPlacementCosts(graph: Graph): void {
  graph.edgeLengthCache.clear();
  graph.crossingCost = 0;
  graph.turnCost = 0;
  graph.nonCenterPortCost = 0;
}
