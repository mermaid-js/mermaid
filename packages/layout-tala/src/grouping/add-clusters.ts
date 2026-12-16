// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/grouping/clusters.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/grouping/clusters.go (d2 411e9ce52):
// `AddClusters`, with its closures `nextVesselID`, `chargeClusterKernel`, `maybeCreateCluster`
// and `refreshContainerEstimate` as methods of one discovery.
//
// Go first calls `layoutgraph.Validate(ctx, "AddClusters", graph)`, the engine's topology
// preflight (topology_preflight.go), which #1479 ports. It changes nothing on a valid graph.

import { GoRand } from '../go-rand/index.ts';
import type { Cluster, ClusterArrangement } from '../layoutgraph/cluster.ts';
import { containerRdfsOrder, sequenceOrder, treeOrder } from '../layoutgraph/graph.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { entityId, ROOT_ID } from '../layoutgraph/id.ts';
import type { EntityId } from '../layoutgraph/id.ts';
import { containerPadding } from '../layoutgraph/node-fit.ts';
import { adjacent, isContainerNode } from '../layoutgraph/node-geometry.ts';
import { flipClusterArrangement } from '../layoutgraph/node-placement-access.ts';
import { sameShape } from '../layoutgraph/node-sequences.ts';
import { newNode } from '../layoutgraph/node.ts';
import type { Node } from '../layoutgraph/node.ts';
import { ensureTransactionWorkGuard } from '../layoutgraph/run-context.ts';
import type { RunContext } from '../layoutgraph/run-context.ts';
import { restoreGraphState } from '../layoutgraph/transaction.ts';
import { newGraphStateSnapshot, updateGraphState } from '../layoutgraph/transaction-state.ts';
import type { Tree } from '../layoutgraph/tree.ts';
import type { WorkGuard } from '../limits/work.ts';
import { aspectRatio1 } from '../shape/fit.ts';
import {
  buildClusterDiscoveryIndex,
  clusterIncidentEdges,
  clusterIsDescendantOfGuarded,
  signaturesMatch,
} from './cluster-discovery.ts';
import type { ClusterDiscoveryIndex, ClusterDiscoveryInfo } from './cluster-discovery.ts';
import { MAX_INT64 } from './sequences.ts';
import {
  abductClusterEdges,
  addCluster,
  assignArrangement,
  createVessel,
  paddingBetween,
} from './clusters.ts';
import { validate } from '../layoutgraph/topology-preflight.ts';

/** Go's `maxSizeDiff`: how much larger one member may be than another. */
const MAX_SIZE_DIFF = 4.0;

/**
 * Go's `AddClusters`: discovers interchangeable sibling nodes and replaces accepted groups with
 * temporary vessels for node placement. Each container draws its arrangements from a stream of
 * its own, seeded with `randomSeed`; vessel ids come from `random`. A failure puts the graph
 * back as it was.
 */
export function addClusters(
  ctx: RunContext,
  graph: Graph,
  randomSeed: bigint | number,
  random: GoRand
): void {
  validate('AddClusters', graph);
  const guard = ensureTransactionWorkGuard(ctx);
  const containerOrder = containerRdfsOrder(graph, undefined, guard);
  const stageState = newGraphStateSnapshot({ captureTopology: true, captureEdgeRoutes: true });
  updateGraphState(stageState, graph, guard);
  let complete = false;
  try {
    graph.clusters.clear();
    const index = buildClusterDiscoveryIndex(graph, containerOrder, guard);
    const discovery = new ClusterDiscovery(graph, random, guard, index);
    for (const container of [...containerOrder, undefined]) {
      guard.step();
      discovery.discoverIn(container, new GoRand(randomSeed));
      discovery.refreshContainerEstimate(container);
    }
    complete = true;
  } finally {
    if (!complete) restoreGraphState(graph, stageState);
  }
}

/** The state of one `AddClusters` call. */
class ClusterDiscovery {
  readonly reservedIds = new Set<EntityId>();

  constructor(
    readonly graph: Graph,
    readonly random: GoRand,
    readonly guard: WorkGuard,
    readonly index: ClusterDiscoveryIndex
  ) {
    this.reserveIds();
  }

  private info(node: Node, message: string): ClusterDiscoveryInfo {
    const info = this.index.infos.get(node);
    if (info === undefined) throw new Error(`TALA AddClusters cannot find ${message}`);
    return info;
  }

  private reserveIds(): void {
    const { graph, guard } = this;
    for (const node of graph.nodes) {
      guard.step();
      this.reservedIds.add(node.id);
    }
    for (const vessel of sequenceOrder(graph)) {
      guard.step();
      this.reservedIds.add(vessel.id);
      for (const node of graph.sequences.get(vessel)?.nodes ?? []) {
        guard.step();
        this.reservedIds.add(node.id);
      }
    }
    const seenTrees = new Set<Tree>();
    for (const sentinel of treeOrder(graph)) {
      guard.step();
      if (sentinel !== undefined) this.reservedIds.add(sentinel.id);
      const stack = [...(graph.trees.get(sentinel) ?? [])];
      while (stack.length > 0) {
        guard.step();
        const tree = stack.pop() as Tree;
        if (seenTrees.has(tree)) continue;
        seenTrees.add(tree);
        this.reservedIds.add(tree.node.id);
        stack.push(...tree.children);
      }
    }
  }

  /** Go's `nextVesselID`: the first id from `candidate` on that is not reserved. */
  private nextVesselId(candidate: EntityId): EntityId {
    let id = candidate;
    for (;;) {
      this.guard.step();
      if (!this.reservedIds.has(id)) return id;
      const value = BigInt(id);
      id = entityId(value === MAX_INT64 ? 0n : value + 1n);
    }
  }

  /** Go's `chargeClusterKernel`: the work of the members' pairwise and sorting passes. */
  chargeClusterKernel(cluster: Cluster): void {
    const count = cluster.nodes.length;
    for (let i = 0; i < count * count; i++) this.guard.step();
    for (let width = 1; width < count; width *= 2) {
      for (let i = 0; i < count; i++) this.guard.step();
      if (width > Math.trunc(count / 2)) break;
    }
  }

  /**
   * Go's `maybeCreateCluster`: installs the cluster in `arrangement`, unless a member has an
   * edge to its own ancestor.
   */
  private maybeCreateCluster(cluster: Cluster, arrangement: ClusterArrangement): boolean {
    const { graph, guard } = this;
    for (const node of cluster.nodes) {
      guard.step();
      for (const edge of node.edges) {
        guard.step();
        if (clusterIsDescendantOfGuarded(node, adjacent(node, edge), guard)) return false;
      }
    }
    const vesselId = this.nextVesselId(entityId(this.random.int63()));
    const clusterEdges = clusterIncidentEdges(
      cluster,
      this.index.infos,
      this.index.edgeOrder,
      guard
    );
    this.chargeClusterKernel(cluster);
    cluster.arrangement = arrangement;
    cluster.desiredArrangement = arrangement;
    cluster.padding = paddingBetween(cluster, false);
    cluster.vessel = createVessel(cluster, vesselId);
    addCluster(graph, cluster);
    guard.step();
    abductClusterEdges(cluster, clusterEdges, guard);
    this.index.refreshAfterClusterAbduction(graph, cluster, clusterEdges, guard);
    this.reservedIds.add(vesselId);
    for (const node of cluster.nodes) {
      guard.step();
      this.reservedIds.add(node.id);
    }
    return true;
  }

  /** Go's `refreshContainerEstimate`: the container's size, estimated from its children. */
  refreshContainerEstimate(container: Node | undefined): void {
    if (container === undefined || !isContainerNode(container)) return;
    const info = this.info(container, 'container discovery index');
    const padding = containerPadding(this.graph, container, true);
    let childrenWidth = 0;
    let childrenHeight = 0;
    for (const child of this.graph.containers.get(container) ?? []) {
      this.guard.step();
      const childInfo = this.index.infos.get(child);
      childrenWidth += childInfo?.estimatedWidth ?? child.width;
      childrenHeight += childInfo?.estimatedHeight ?? child.height;
    }
    info.estimatedWidth = Math.max(container.width, childrenWidth + padding.left + padding.right);
    info.estimatedHeight = Math.max(
      container.height,
      childrenHeight + padding.top + padding.bottom
    );
  }

  /** The loop of Go's `AddClusters` over one container's children. */
  discoverIn(container: Node | undefined, rng: GoRand): void {
    const { graph, guard } = this;
    // Go ranges over the slice it read here; a vessel appended to the container later is not
    // part of it.
    const children = [...(graph.containers.get(container) ?? [])];
    for (const node of children) {
      guard.step();
      const info = this.info(node, 'node discovery index');
      if (info.noClustering || node.cluster !== undefined) continue;
      if (this.connectedToCluster(node) || info.toTableColumn) continue;
      const found = this.similarSiblings(node, info, children);
      if (found.nodes.length <= 1) continue;
      const cluster = this.newCluster(found.nodes, container);
      this.chargeClusterKernel(cluster);
      const initial = assignArrangement(cluster, found.isConnectedToSequence, rng);
      if (!this.maybeCreateCluster(cluster, initial)) {
        this.maybeCreateCluster(cluster, flipClusterArrangement(initial));
      }
    }
  }

  /** The cluster of `nodes`, with a fixed size when one of them keeps its aspect ratio. */
  private newCluster(nodes: Node[], container: Node | undefined): Cluster {
    const cluster: Cluster = {
      // Go leaves the vessel nil until `CreateVessel`; this stands in for it until then.
      vessel: newNode(ROOT_ID, 0, 0),
      nodes,
      arrangement: '',
      desiredArrangement: '',
      graph: this.graph,
      edgeAbductions: [],
      padding: 0,
      fixedSize: false,
      container,
    };
    for (const member of nodes) {
      this.guard.step();
      if (aspectRatio1(member.shape)) {
        cluster.fixedSize = true;
        break;
      }
    }
    return cluster;
  }

  private connectedToCluster(node: Node): boolean {
    for (const edge of node.edges) {
      this.guard.step();
      if (adjacent(node, edge).isClusterVessel) return true;
    }
    return false;
  }

  /**
   * The siblings of `node` that may share its cluster: the same shape, sizes within a factor
   * of four, the same neighbours and edges that meet them alike. `isConnectedToSequence` is
   * Go's flag, which stays set once a compared neighbour is a sequence step.
   */
  private similarSiblings(node: Node, info: ClusterDiscoveryInfo, children: readonly Node[]) {
    const nodes = [node];
    let isConnectedToSequence = false;
    for (const otherNode of children) {
      this.guard.step();
      if (otherNode === node || !sameShape(otherNode, node)) continue;
      const otherInfo = this.info(otherNode, 'comparison-node discovery index');
      if (otherInfo.noClustering || otherNode.cluster !== undefined || otherInfo.toTableColumn) {
        continue;
      }
      if (!similarSizes(info, otherInfo)) continue;
      const shared = this.sharedNeighbours(info, otherInfo);
      isConnectedToSequence ||= shared.sequence;
      if (shared.same && signaturesMatch(info.edgeSignature, otherInfo.edgeSignature)) {
        nodes.push(otherNode);
      }
    }
    return { nodes, isConnectedToSequence };
  }

  /**
   * Whether two nodes have the same neighbours, and whether a neighbour compared on the way is
   * a sequence step (Go's `isConnectedToSequence`, set before the comparison can stop).
   */
  private sharedNeighbours(info: ClusterDiscoveryInfo, otherInfo: ClusterDiscoveryInfo) {
    let sequence = false;
    if (info.neighbors.length === 0 || info.neighbors.length !== otherInfo.neighbors.length) {
      return { same: false, sequence };
    }
    for (const adjacentNode of info.neighbors) {
      this.guard.step();
      sequence ||= adjacentNode?.sequence !== undefined;
      if (!otherInfo.neighborSet.has(adjacentNode)) return { same: false, sequence };
    }
    return { same: true, sequence };
  }
}

/** Neither estimated size is more than `MAX_SIZE_DIFF` times the other. */
function similarSizes(a: ClusterDiscoveryInfo, b: ClusterDiscoveryInfo): boolean {
  return !(
    MAX_SIZE_DIFF * b.estimatedWidth < a.estimatedWidth ||
    MAX_SIZE_DIFF * a.estimatedWidth < b.estimatedWidth ||
    MAX_SIZE_DIFF * b.estimatedHeight < a.estimatedHeight ||
    MAX_SIZE_DIFF * a.estimatedHeight < b.estimatedHeight
  );
}
