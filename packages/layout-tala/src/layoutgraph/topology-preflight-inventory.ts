// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/layoutgraph/topology_preflight.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/layoutgraph/topology_preflight.go
// (d2 411e9ce52): the inventory walk that `validateEngineGraphWith` and
// `validateCombineNodeTopology` share: the reference count, the `queue…` closures and the loop
// that follows every reference of a queued record. Go writes the walk twice, with two error
// texts; here it is one class that takes the texts. `validateCombineNodeTopology` has no tree
// queue: nothing but the graph's tree maps queues a tree, so its tree queue stays empty.
//
// Not ported:
// - Go's `preflightSlot` hints (`useHints`) and `preflightScratchPool`. The records have no
//   slot fields, so the inventory is always Go's map form (`validateEngineGraphWith(…, false)`),
//   which answers the same, and its storage is made for each validation.
// - `accountSpareCapacity`: an array has no spare capacity, so it adds nothing (D777), and
//   its "has invalid slice capacity" error cannot occur. A route is charged its points where
//   Go charges the capacity of `edge.Points`.
// - `guard.Check()` and `guard.Finish()`, which only poll Go's context.

import { MAX_ENGINE_EDGES, MAX_ENGINE_NODES, MAX_ENGINE_ROUTE_POINTS } from '../limits/work.ts';
import type { WorkGuard } from '../limits/work.ts';
import type { Cluster, EdgeAbduction } from './cluster.ts';
import type { Edge } from './edge.ts';
import type { Hierarchy } from './hierarchy.ts';
import type { HerdAssignment, Node } from './node.ts';
import type { Sequence } from './sequence.ts';
import { MAX_TOPOLOGY_REFERENCES } from './structure-limits.ts';
import { TopologyError } from './topology-preflight-errors.ts';
import type { Tree } from './tree.ts';

/** The two texts in which Go's two walks differ. */
export interface TopologyTexts {
  /** What starts every limit error: `TALA engine` or `TALA CombineSubgraphs`. */
  readonly subject: string;
  /** What comes before the kind in Go's `structuralNil`. */
  readonly nilPrefix: string;
}

/** Records of one kind: those seen, and the queue of those whose references wait. */
interface Pending<T> {
  readonly seen: Set<T>;
  readonly queue: T[];
  next: number;
}

const pending = <T>(): Pending<T> => ({ seen: new Set(), queue: [], next: 0 });

/**
 * The bounded inventory of every record a graph's topology reaches. Each reference costs one
 * unit of `guard` and counts toward `MAX_TOPOLOGY_REFERENCES`.
 */
export class TopologyInventory {
  /** Go's `nodes`: each inventory node's slot in `nodeQueue`. */
  private readonly nodes = new Map<Node, number>();
  readonly nodeQueue: Node[] = [];
  private nextNode = 0;
  private readonly edges = pending<Edge>();
  private readonly clusters = pending<Cluster>();
  private readonly sequences = pending<Sequence>();
  private readonly trees = pending<Tree>();
  private readonly abductions = pending<EdgeAbduction>();
  private readonly herds = pending<HerdAssignment>();
  private readonly hierarchies = pending<Hierarchy>();
  private referenceCount = 0;
  private routePointCount = 0;

  constructor(
    readonly guard: WorkGuard,
    private readonly texts: TopologyTexts
  ) {}

  /** Go's `treeQueue`: every tree found, in the order it was found. */
  get treeQueue(): readonly Tree[] {
    return this.trees.queue;
  }

  /** Go's `structuralNil`. */
  structuralNil(kind: string): TopologyError {
    return new TopologyError(`${this.texts.nilPrefix} ${kind}`);
  }

  /**
   * Go's `addReference`. The error does not name the reference: which one crosses the limit
   * depends on the order of a map.
   */
  private addReference(): void {
    if (this.referenceCount >= MAX_TOPOLOGY_REFERENCES) {
      throw new TopologyError(
        `${this.texts.subject} topology references exceed limit ${MAX_TOPOLOGY_REFERENCES}`
      );
    }
    this.referenceCount++;
    this.guard.step();
  }

  /** Go's `queueNode`. Returns nothing: an optional reference to no node is fine. */
  queueNode(node: Node | undefined, required: boolean, kind: string): void {
    if (node === undefined) {
      if (required) throw this.structuralNil(kind);
      return;
    }
    this.addReference();
    if (this.nodes.has(node)) return;
    if (this.nodes.size >= MAX_ENGINE_NODES) {
      throw new TopologyError(
        `${this.texts.subject} unique node count exceeds limit ${MAX_ENGINE_NODES}`
      );
    }
    this.nodes.set(node, this.nodeQueue.length);
    this.nodeQueue.push(node);
  }

  /** Go's `queueEdge`. */
  queueEdge(edge: Edge | undefined, required: boolean, kind: string): void {
    if (!this.reference(edge, required, kind) || this.edges.seen.has(edge)) return;
    if (this.edges.seen.size >= MAX_ENGINE_EDGES) {
      throw new TopologyError(
        `${this.texts.subject} unique edge count exceeds limit ${MAX_ENGINE_EDGES}`
      );
    }
    this.edges.seen.add(edge);
    this.edges.queue.push(edge);
  }

  /** Go's `queueCluster`. */
  queueCluster(cluster: Cluster | undefined, required: boolean, kind: string): void {
    this.queueRecord(this.clusters, cluster, required, kind);
  }

  /** Go's `queueSequence`. */
  queueSequence(sequence: Sequence | undefined, required: boolean, kind: string): void {
    this.queueRecord(this.sequences, sequence, required, kind);
  }

  /** Go's `queueTree`. */
  queueTree(tree: Tree | undefined, required: boolean, kind: string): void {
    this.queueRecord(this.trees, tree, required, kind);
  }

  /** The nil check and the reference charge every `queue…` starts with. */
  private reference<T>(record: T | undefined, required: boolean, kind: string): record is T {
    if (record === undefined) {
      if (required) throw this.structuralNil(kind);
      return false;
    }
    this.addReference();
    return true;
  }

  /** Go's `queueCluster` and the five closures written like it. */
  private queueRecord<T>(
    records: Pending<T>,
    record: T | undefined,
    required: boolean,
    kind: string
  ): void {
    if (!this.reference(record, required, kind) || records.seen.has(record)) return;
    records.seen.add(record);
    records.queue.push(record);
  }

  /**
   * Go's inventory slot of a node (`inventorySlot`, `combineSlotOf`): -1 for the root and for
   * a node outside the inventory.
   */
  slotOf(node: Node | undefined): number {
    return node === undefined ? -1 : (this.nodes.get(node) ?? -1);
  }

  /**
   * Go's inventory loop: follows the references of every queued record until no queue has one
   * left, nodes first, then edges, clusters, sequences, trees, abductions, herd assignments
   * and hierarchies, as Go's `switch` orders them.
   */
  drain(): void {
    for (;;) {
      if (this.nextNode < this.nodeQueue.length) {
        this.visitNode(this.nodeQueue[this.nextNode++] as Node);
        continue;
      }
      if (!this.visitNextRecord()) return;
    }
  }

  /** Visits the first waiting record that is not a node; false when none waits. */
  private visitNextRecord(): boolean {
    const edge = next(this.edges);
    if (edge !== undefined) {
      this.visitEdge(edge);
      return true;
    }
    const cluster = next(this.clusters);
    if (cluster !== undefined) {
      this.visitGroup(cluster, 'cluster');
      return true;
    }
    const sequence = next(this.sequences);
    if (sequence !== undefined) {
      this.visitGroup(sequence, 'sequence');
      return true;
    }
    const tree = next(this.trees);
    if (tree !== undefined) {
      this.visitTree(tree);
      return true;
    }
    const abduction = next(this.abductions);
    if (abduction !== undefined) {
      this.visitAbduction(abduction);
      return true;
    }
    const herd = next(this.herds);
    if (herd !== undefined) {
      this.visitHerd(herd);
      return true;
    }
    const hierarchy = next(this.hierarchies);
    if (hierarchy !== undefined) {
      this.visitHierarchy(hierarchy);
      return true;
    }
    return false;
  }

  private visitNode(node: Node): void {
    this.queueNode(node.container, false, 'node container');
    for (const edge of node.edges) this.queueEdge(edge, true, 'node edge');
    for (const near of node.nears) this.queueNode(near, true, 'near node');
    for (const neighbor of node.longDistanceNeighborRequirements?.keys() ?? []) {
      this.queueNode(neighbor, true, 'long-distance neighbor requirement key');
    }
    this.queueCluster(node.cluster, false, 'node cluster');
    this.queueSequence(node.sequence, false, 'node sequence');
    this.queueRecord(this.herds, node.herdAssignment, false, 'node herd assignment');
    this.queueRecord(this.hierarchies, node.hierarchy, false, 'node hierarchy');
  }

  private visitEdge(edge: Edge): void {
    this.queueNode(edge.from, true, 'edge source');
    this.queueNode(edge.to, true, 'edge target');
    const pointCount = edge.points.length;
    if (pointCount > MAX_ENGINE_ROUTE_POINTS - this.routePointCount) {
      throw new TopologyError(
        `${this.texts.subject} route point count exceeds limit ${MAX_ENGINE_ROUTE_POINTS}`
      );
    }
    this.routePointCount += pointCount;
    for (let i = 0; i < pointCount; i++) {
      if (edge.points[i] === undefined) throw this.structuralNil('edge route point');
      this.guard.step();
    }
  }

  /** Go's cluster case and its sequence case, which differ in the word only. */
  private visitGroup(group: Cluster | Sequence, word: 'cluster' | 'sequence'): void {
    this.queueNode(group.vessel, true, `${word} vessel`);
    this.queueNode(group.container, false, `${word} container`);
    for (const node of group.nodes) this.queueNode(node, true, `${word} node`);
    for (const abduction of group.edgeAbductions) {
      this.queueRecord(this.abductions, abduction, true, `${word} edge abduction`);
    }
  }

  private visitTree(tree: Tree): void {
    this.queueNode(tree.node, true, 'tree node');
    this.queueTree(tree.parent, false, 'tree parent');
    this.queueEdge(tree.sentinelEdge, false, 'tree sentinel edge');
    for (const child of tree.children) this.queueTree(child, true, 'tree child');
  }

  private visitAbduction(abduction: EdgeAbduction): void {
    this.queueEdge(abduction.edge, true, 'abducted edge');
    this.queueNode(abduction.originallyFrom, false, 'abduction original source');
    this.queueNode(abduction.originallyTo, false, 'abduction original target');
    this.queueNode(abduction.currentFrom, false, 'abduction current source');
    this.queueNode(abduction.currentTo, false, 'abduction current target');
  }

  private visitHerd(herd: HerdAssignment): void {
    for (const node of herd.oppositeSidePaired) {
      this.queueNode(node, true, 'opposite-side herd node');
    }
    for (const node of herd.sameSidePaired) this.queueNode(node, true, 'same-side herd node');
  }

  private visitHierarchy(hierarchy: Hierarchy): void {
    for (const node of hierarchy.levels.keys()) this.queueNode(node, true, 'hierarchy level node');
  }
}

/** The next waiting record of one kind, taken from its queue. */
function next<T>(records: Pending<T>): T | undefined {
  return records.next < records.queue.length ? records.queue[records.next++] : undefined;
}
