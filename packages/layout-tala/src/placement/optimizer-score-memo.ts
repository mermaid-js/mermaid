// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/placement/optimizer_score_memo.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/placement/optimizer_score_memo.go (d2 411e9ce52):
// the sized optimizer's score memo (`optimizerScoreMemo`: epochs, the move clock, the slot
// table) and the state image (`optimizerStateImage`) that decides whether a failed transpose or
// the owner's stages between optimize calls left the graph as it was.
//
// Go keeps released tables in a bounded package cache (`scoreTableCache`); here a table is
// allocated plainly and dropped with the memo (no module state), so `getScoreTable` allocates
// and `putScoreTable` is gone. Go's float64 bit patterns are kept as the numbers and compared
// with `Object.is`, which is a comparison of bits (a NaN is any NaN).
//
// The memo's scores are only used where `usable` allows them, which needs a context with a Done
// channel (a skipped scoring call skips only cancellation polls). The port has no cancellation,
// so, as Go's memo under a context without one, it never answers a score: what stays live is
// the epoch and the move clock, which `optimizer_quiet.go` reads to name graph states.

import { float64bits } from '../go-math/bits.ts';
import type { Orientation } from '../geo/orientation.ts';
import type { Cluster, ClusterArrangement, EdgeAbduction } from '../layoutgraph/cluster.ts';
import { routingCosts } from '../layoutgraph/graph-costs.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import type { HerdAssignment, Node } from '../layoutgraph/node.ts';
import type { RunContext, ScoreMemoStats } from '../layoutgraph/run-context.ts';
import type { NodePositionSnapshot } from './types.ts';

export type { ScoreMemoStats } from '../layoutgraph/run-context.ts';

/** Go's memo entry levels: empty, a lower bound of `Score`, `Score`, or all three scores. */
export const SCORE_MEMO_EMPTY = 0;
export const SCORE_MEMO_LOWER_BOUND = 1;
export const SCORE_MEMO_EDGE_LENGTH = 2;
export const SCORE_MEMO_ALL = 3;

/** Go's `optimizerScoreSlot`. `x`, `y`, `turn` and `crossing` stand for their bits. */
export interface OptimizerScoreSlot {
  node: Node | undefined;
  x: number;
  y: number;
  /** The slot is empty unless this is the memo's epoch. */
  version: number;
  /** The move clock when stored. */
  clock: number;
  turn: number;
  crossing: number;
  level: number;
  score: number;
  columnCrossing: number;
  symmetry: number;
}

function emptySlot(): OptimizerScoreSlot {
  return {
    node: undefined,
    x: 0,
    y: 0,
    version: 0,
    clock: 0,
    turn: 0,
    crossing: 0,
    level: SCORE_MEMO_EMPTY,
    score: 0,
    columnCrossing: 0,
    symmetry: 0,
  };
}

/** Go's `minScoreTableSlots`. */
const MIN_SCORE_TABLE_SLOTS = 64;

/** Go's `optimizerScoreTable`. */
export interface OptimizerScoreTable {
  slots: OptimizerScoreSlot[];
}

/** Go's `getScoreTable`: a cleared table of `size` slots (allocated: no cache). */
export function getScoreTable(size: number): OptimizerScoreTable {
  const slots: OptimizerScoreSlot[] = [];
  for (let i = 0; i < size; i++) slots.push(emptySlot());
  return { slots };
}

/** `math.Float64bits(a) == math.Float64bits(b)`. */
function sameBits(a: number, b: number): boolean {
  return Object.is(a, b);
}

const MASK64 = (1n << 64n) - 1n;

/** Go's `optimizerScoreHash`: mixes a node's id with a position's bits. */
export function optimizerScoreHash(id: number | bigint, x: number, y: number): bigint {
  let h = ((BigInt(id) * 0x9e3779b97f4a7c15n) & MASK64) ^ float64bits(x);
  h = (h * 0xbf58476d1ce4e5b9n) & MASK64;
  h ^= (float64bits(y) + (h >> 29n)) & MASK64;
  h = (h * 0x94d049bb133111ebn) & MASK64;
  return h ^ (h >> 32n);
}

/** Go's `positionsExact`: every snapshot node is at its recorded position, bit for bit. */
export function positionsExact(snapshots: readonly NodePositionSnapshot[]): boolean {
  for (const snapshot of snapshots) {
    const current = snapshot.node.topLeft;
    const recorded = snapshot.topLeft;
    if ((current === undefined) !== (recorded.pointer === undefined)) return false;
    if (current !== undefined) {
      const value = recorded.value;
      if (!sameBits(current.x, value.x) || !sameBits(current.y, value.y)) return false;
    }
  }
  return true;
}

/** The sets of Go's `optimizerMutationSnapshot` that `capture` and `matches` read. */
export interface OptimizerMutationSets {
  readonly nodes: readonly { readonly node: Node }[];
  readonly clusters: readonly { readonly cluster: Cluster }[];
  readonly herds: readonly { readonly herd: HerdAssignment }[];
}

/** Go's `optimizerImageNode`. */
export interface OptimizerImageNode {
  node: Node;
  x: number;
  y: number;
  width: number;
  height: number;
  placed: boolean;
}

/** Go's `optimizerImageCluster`. */
export interface OptimizerImageCluster {
  cluster: Cluster;
  arrangement: ClusterArrangement;
  desired: ClusterArrangement;
  padding: number;
}

/** Go's `optimizerImageHerd`. */
export interface OptimizerImageHerd {
  herd: HerdAssignment;
  orientation: Orientation;
  val: number;
}

/** Go's `imageNodeOf`. */
export function imageNodeOf(node: Node): OptimizerImageNode {
  const entry: OptimizerImageNode = {
    node,
    x: 0,
    y: 0,
    width: node.width,
    height: node.height,
    placed: false,
  };
  if (node.topLeft !== undefined) {
    entry.placed = true;
    entry.x = node.topLeft.x;
    entry.y = node.topLeft.y;
  }
  return entry;
}

/** Go's `imageClusterOf`. */
export function imageClusterOf(cluster: Cluster): OptimizerImageCluster {
  return {
    cluster,
    arrangement: cluster.arrangement,
    desired: cluster.desiredArrangement,
    padding: cluster.padding,
  };
}

/** Go's `imageHerdOf`. */
export function imageHerdOf(herd: HerdAssignment): OptimizerImageHerd {
  return { herd, orientation: herd.orientation, val: herd.val };
}

function sameImageNode(a: OptimizerImageNode, b: OptimizerImageNode): boolean {
  return (
    a.node === b.node &&
    sameBits(a.x, b.x) &&
    sameBits(a.y, b.y) &&
    sameBits(a.width, b.width) &&
    sameBits(a.height, b.height) &&
    a.placed === b.placed
  );
}

function sameImageCluster(a: OptimizerImageCluster, b: OptimizerImageCluster): boolean {
  return (
    a.cluster === b.cluster &&
    a.arrangement === b.arrangement &&
    a.desired === b.desired &&
    sameBits(a.padding, b.padding)
  );
}

function sameImageHerd(a: OptimizerImageHerd, b: OptimizerImageHerd): boolean {
  return a.herd === b.herd && a.orientation === b.orientation && sameBits(a.val, b.val);
}

/**
 * Part of Go's `(*optimizerStateImage).captureGraph`: `add`s `node`'s container, cluster and
 * sequence members, in that order.
 */
function addMembers(graph: Graph, node: Node, add: (node: Node) => void): void {
  for (const child of graph.containers.get(node) ?? []) add(child);
  const cluster = graph.clusters.get(node);
  if (cluster !== undefined) for (const child of cluster.nodes) add(child);
  const sequence = graph.sequences.get(node);
  if (sequence !== undefined) for (const child of sequence.nodes) add(child);
}

/**
 * Go's `optimizerStateImage`: the state of the optimizer's mutation snapshot sets and the routing
 * costs, as bits: what a transpose that opened a transaction could have changed.
 */
export class OptimizerStateImage {
  /** The memo epoch and move clock the image describes; version 0: none. */
  version = 0;
  clock = 0;
  nodes: OptimizerImageNode[] = [];
  clusters: OptimizerImageCluster[] = [];
  herds: OptimizerImageHerd[] = [];
  turn = 0;
  crossing = 0;
  graphNodes = 0;
  graphClusters = 0;

  /** Go's `(*optimizerStateImage).release`. */
  release(): void {
    this.nodes = [];
    this.clusters = [];
    this.herds = [];
    this.version = 0;
  }

  /** Go's `(*optimizerStateImage).capture`: the current state of the snapshot's sets. */
  capture(graph: Graph, snapshot: OptimizerMutationSets, version: number, clock: number): void {
    this.release();
    for (const entry of snapshot.nodes) this.nodes.push(imageNodeOf(entry.node));
    for (const entry of snapshot.clusters) this.clusters.push(imageClusterOf(entry.cluster));
    for (const entry of snapshot.herds) this.herds.push(imageHerdOf(entry.herd));
    const costs = routingCosts(graph);
    this.turn = costs.turn;
    this.crossing = costs.crossing;
    this.version = version;
    this.clock = clock;
  }

  /**
   * Go's `(*optimizerStateImage).captureGraph`: the state of the graph's snapshot set (graph
   * nodes, then their container, cluster and sequence members, breadth first), every cluster and
   * every herd fence of those nodes. Go leaves no image when it meets a nil node, which the
   * port's records cannot hold.
   */
  captureGraph(graph: Graph, version: number, clock: number): void {
    this.release();
    const seen = new Set<Node>();
    const add = (node: Node): void => {
      if (seen.has(node)) return;
      seen.add(node);
      this.nodes.push(imageNodeOf(node));
    };
    for (const node of graph.nodes) add(node);
    // Breadth first: an array iterator also visits the entries pushed while it runs.
    for (const entry of this.nodes) addMembers(graph, entry.node, add);
    for (const cluster of graph.clusters.values()) this.clusters.push(imageClusterOf(cluster));
    this.captureHerds();
    const costs = routingCosts(graph);
    this.turn = costs.turn;
    this.crossing = costs.crossing;
    this.version = version;
    this.clock = clock;
    this.graphNodes = graph.nodes.length;
    this.graphClusters = graph.clusters.size;
  }

  /** Part of Go's `(*optimizerStateImage).captureGraph`: the herd fences of the recorded nodes. */
  private captureHerds(): void {
    for (const entry of this.nodes) {
      const herd = entry.node.herdAssignment;
      if (herd !== undefined) this.herds.push(imageHerdOf(herd));
    }
  }

  /**
   * Go's `(*optimizerStateImage).unchanged`: every recorded node, cluster, herd fence and the
   * routing costs still have the recorded bits, and the graph still has as many nodes (the first
   * recorded ones, in order) and clusters.
   */
  unchanged(graph: Graph): boolean {
    if (
      this.version === 0 ||
      graph.nodes.length !== this.graphNodes ||
      graph.clusters.size !== this.graphClusters
    ) {
      return false;
    }
    for (let i = 0; i < graph.nodes.length; i++) {
      if (this.nodes[i]?.node !== graph.nodes[i]) return false;
    }
    return this.entriesHold() && this.costsHold(graph);
  }

  /** Go's `(*optimizerStateImage).matches`: the snapshot's sets still have the recorded state. */
  matches(graph: Graph, snapshot: OptimizerMutationSets): boolean {
    if (
      snapshot.nodes.length !== this.nodes.length ||
      snapshot.clusters.length !== this.clusters.length ||
      snapshot.herds.length !== this.herds.length
    ) {
      return false;
    }
    for (let i = 0; i < this.nodes.length; i++) {
      if (snapshot.nodes[i]?.node !== this.nodes[i]?.node) return false;
    }
    return this.entriesHold() && this.costsHold(graph);
  }

  /** The recorded nodes, clusters and herd fences have their recorded bits. */
  private entriesHold(): boolean {
    for (const entry of this.nodes) {
      if (!sameImageNode(imageNodeOf(entry.node), entry)) return false;
    }
    for (const entry of this.clusters) {
      if (!sameImageCluster(imageClusterOf(entry.cluster), entry)) return false;
    }
    for (const entry of this.herds) {
      if (!sameImageHerd(imageHerdOf(entry.herd), entry)) return false;
    }
    return true;
  }

  private costsHold(graph: Graph): boolean {
    const costs = routingCosts(graph);
    return sameBits(costs.turn, this.turn) && sameBits(costs.crossing, this.crossing);
  }
}

/** What `usable` returns: the routing cost bits stored with entries, and whether to use it. */
export interface ScoreMemoUse {
  turn: number;
  crossing: number;
  ok: boolean;
}

/**
 * Go's `optimizerScoreMemo`: the scores of the current epoch in an open addressing table whose
 * slots of other epochs count as empty.
 */
export class OptimizerScoreMemo {
  stats: ScoreMemoStats | undefined = undefined;
  enabled = false;
  /** Set while the optimizer scores with other edges (hub re-search). */
  suspended = false;
  /** The epoch. */
  version = 0;
  /** The last epoch handed out. */
  next = 0;
  /** The move clock. */
  clock = 0;
  lastMover: Node | undefined = undefined;
  lastMove = 0;
  /** The latest move of a node other than `lastMover` (0: none in this epoch). */
  otherMove = 0;
  table: OptimizerScoreTable | undefined = undefined;
  spare: OptimizerScoreTable | undefined = undefined;
  slots: OptimizerScoreSlot[] = [];
  /** Slots of the current epoch. */
  used = 0;
  readonly image = new OptimizerStateImage();

  /** Go's `verifyHit`: hands a memo hit to the tests' check, when the stats ask for one. */
  verifyHit(
    node: Node,
    edgeAbductions: readonly EdgeAbduction[] | undefined,
    known: OptimizerScoreSlot,
    bound: number,
    offset: number
  ): void {
    const stats = this.stats;
    if (stats?.hitCheck !== undefined) {
      stats.hitCheck(stats, { node, edgeAbductions, known, bound, offset });
    }
  }

  /** Go's `enable`: turns the memo on with an empty first epoch, unless ctx asks for it off. */
  enable(ctx: RunContext): void {
    const stats = ctx.scoreMemoStats;
    if (stats !== undefined) {
      this.stats = stats;
      if (stats.off) return;
    }
    this.enabled = true;
    this.invalidate();
  }

  /** Go's `invalidate`: starts a new epoch; every stored score becomes unusable. */
  invalidate(): void {
    this.next++;
    this.version = this.next;
    this.used = 0;
    this.lastMover = undefined;
    this.lastMove = 0;
    this.otherMove = 0;
  }

  /** Go's `moved`: `node` (with its descendants) moved and nothing else changed. */
  moved(node: Node): void {
    this.clock++;
    if (node !== this.lastMover) {
      this.otherMove = this.lastMove;
      this.lastMover = node;
    }
    this.lastMove = this.clock;
  }

  /** Go's `live`: no node other than the slot's own moved since it was stored. */
  live(slot: OptimizerScoreSlot): boolean {
    let latestOther = this.lastMove;
    if (slot.node === this.lastMover) latestOther = this.otherMove;
    return latestOther <= slot.clock;
  }

  /** Go's `slot`: the entry for `node` at (x, y) of the current epoch, or the empty slot. */
  slot(node: Node, x: number, y: number): OptimizerScoreSlot {
    if (this.table === undefined) {
      this.table = getScoreTable(MIN_SCORE_TABLE_SLOTS);
      this.slots = this.table.slots;
    }
    const mask = BigInt(this.slots.length - 1);
    let index = Number(optimizerScoreHash(node.id, x, y) & mask);
    for (;;) {
      const slot = this.slots[index] as OptimizerScoreSlot;
      if (slot.version !== this.version) return slot;
      if (slot.node === node && sameBits(slot.x, x) && sameBits(slot.y, y)) return slot;
      index = (index + 1) & (this.slots.length - 1);
    }
  }

  /** Go's `lookup`: the live entry stored with these routing cost bits, or an empty slot. */
  lookup(node: Node, x: number, y: number, turn: number, crossing: number): OptimizerScoreSlot {
    if (this.table === undefined) return emptySlot();
    let slot: OptimizerScoreSlot | undefined = this.slot(node, x, y);
    if (
      slot.version !== this.version ||
      !this.live(slot) ||
      !sameBits(slot.turn, turn) ||
      !sameBits(slot.crossing, crossing)
    ) {
      slot = undefined;
    }
    const stats = this.stats;
    if (stats !== undefined) {
      stats.lookups++;
      if (slot !== undefined) {
        stats.hits++;
        if (slot.level === SCORE_MEMO_LOWER_BOUND) stats.lowerBounded++;
      }
    }
    return slot === undefined ? emptySlot() : { ...slot };
  }

  /** Go's `store`: records scores unless the entry already holds at least as much. */
  store(entry: OptimizerScoreSlot): void {
    const node = entry.node as Node;
    const slot = this.slot(node, entry.x, entry.y);
    if (slot.version === this.version) {
      if (
        this.live(slot) &&
        slot.level >= entry.level &&
        sameBits(slot.turn, entry.turn) &&
        sameBits(slot.crossing, entry.crossing)
      ) {
        return;
      }
    } else {
      this.used++;
    }
    Object.assign(slot, entry, { version: this.version, clock: this.clock });
    if (2 * this.used > this.slots.length) this.grow();
  }

  /** Go's `grow`: rebuilds the table without its dead slots, doubled unless a quarter full. */
  grow(): void {
    const oldTable = this.table as OptimizerScoreTable;
    const old = oldTable.slots;
    let live = 0;
    for (const slot of old) {
      if (slot.version === this.version && this.live(slot)) live++;
    }
    let size = old.length;
    if (4 * live > size) size *= 2;
    const table = this.clearedTable(size);
    this.table = table;
    this.slots = table.slots;
    this.spare = oldTable;
    this.used = live;
    this.reinsertLive(old);
  }

  /** Part of Go's `grow`: the spare table cleared when it has `size` slots, else a new one. */
  private clearedTable(size: number): OptimizerScoreTable {
    if (this.spare !== undefined && this.spare.slots.length === size) {
      const table = this.spare;
      for (let i = 0; i < table.slots.length; i++) table.slots[i] = emptySlot();
      return table;
    }
    return getScoreTable(size);
  }

  /** Part of Go's `grow`: copies the live slots of `old` of this epoch into the table. */
  private reinsertLive(old: readonly OptimizerScoreSlot[]): void {
    const mask = BigInt(this.slots.length - 1);
    for (const entry of old) {
      if (entry.version !== this.version || !this.live(entry)) continue;
      let index = Number(optimizerScoreHash((entry.node as Node).id, entry.x, entry.y) & mask);
      while ((this.slots[index] as OptimizerScoreSlot).version === this.version) {
        index = (index + 1) & (this.slots.length - 1);
      }
      this.slots[index] = { ...entry };
    }
  }

  /** Go's `release`: drops the tables and node references; the memo works again if used. */
  release(): void {
    this.table = undefined;
    this.spare = undefined;
    this.slots = [];
    this.invalidate();
    this.image.release();
  }

  /**
   * Go's `usable`: whether `node`'s scores may come from the memo for this call, and the routing
   * cost bits stored with its entries. Go answers no unless the memo is on, not suspended, the
   * context has a Done channel (a skipped scoring call may skip only its cancellation polls) and
   * the routing costs the scorer reads are set. The port's context has no Done channel, so this
   * is Go's answer for `context.Background()`: never.
   */
  usable(_ctx: RunContext, _node: Node | undefined): ScoreMemoUse {
    return { turn: 0, crossing: 0, ok: false };
  }
}
