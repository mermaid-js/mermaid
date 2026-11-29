// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/placementcost/graph.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/placementcost/graph.go (d2 411e9ce52): the
// cache key of an EdgeLength evaluation, `EdgeLength`, `GraphEdgeCrossings` and
// `ContainerAlignmentCost`.
//
// Go's scoring functions take a `context.Context` for cancellation and poll it. The port has
// no cancellation (D775): a run stops only on a work guard, and placement scoring charges
// none. So no function here takes a context, and Go's `scoringPoll` is gone. Go also splits a
// large EdgeLength sum across goroutines; the sum is always formed in node order, so the port
// forms it in node order alone.

// cspell:ignore goroutines

import { highWord, lowWord } from '../go-math/bits.ts';
import type { Edge } from '../layoutgraph/edge.ts';
import {
  graphCrossingCost,
  graphNonCenterPortCost,
  lookupEdgeLengthCost,
  routingCosts,
  storeEdgeLengthCost,
} from '../layoutgraph/graph-costs.ts';
import type { RoutingCostState } from '../layoutgraph/graph-costs.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import type { EntityId } from '../layoutgraph/id.ts';
import {
  center,
  containerLevel,
  effectiveContainer,
  isContainerNode,
} from '../layoutgraph/node-geometry.ts';
import type { Node } from '../layoutgraph/node.ts';
import { segmentsCross } from '../layoutgraph/segment-crossing.ts';
import type { Point } from '../geo/point.ts';
import { sumNodeEdgeLengths } from './edge-length-fanout.ts';
import type { EdgeLengthOptions } from './edge-length.ts';

/** Go's `invalidEdgeLengthState`: a graph with an unplaced node has no cache key. */
const INVALID_EDGE_LENGTH_STATE = 0n;

const TWO_POW_32 = 4294967296;

/**
 * Go's `stateHash`: FNV-1a (64-bit) over bytes, kept as two 32-bit words. `word` feeds a value's
 * eight little-endian bytes, as `binary.LittleEndian.PutUint64` wrote them.
 */
class StateHash {
  private hi = 0xcbf29ce4;
  private lo = 0x84222325;

  /** (h ^ b) * 0x100000001b3 mod 2^64. */
  byte(b: number): void {
    const lo = (this.lo ^ b) >>> 0;
    const product = lo * 0x1b3;
    this.lo = product % TWO_POW_32;
    const carry = Math.floor(product / TWO_POW_32);
    this.hi = (this.hi * 0x1b3 + carry + ((lo << 8) >>> 0)) % TWO_POW_32;
  }

  /** Feeds the eight bytes of a 64-bit value, low byte first. */
  word(hi: number, lo: number): void {
    this.byte(lo & 0xff);
    this.byte((lo >>> 8) & 0xff);
    this.byte((lo >>> 16) & 0xff);
    this.byte(lo >>> 24);
    this.byte(hi & 0xff);
    this.byte((hi >>> 8) & 0xff);
    this.byte((hi >>> 16) & 0xff);
    this.byte(hi >>> 24);
  }

  float(value: number): void {
    this.word(highWord(value), lowWord(value));
  }

  id(value: EntityId): void {
    if (typeof value === 'number' && value >= 0) {
      this.word(Math.floor(value / TWO_POW_32), value % TWO_POW_32);
      return;
    }
    const bits = BigInt.asUintN(64, BigInt(value));
    this.word(Number(bits >> 32n), Number(bits & 0xffffffffn));
  }

  value(): bigint {
    return (BigInt(this.hi) << 32n) | BigInt(this.lo);
  }
}

/** Go's `edgeLengthStateHeader`: hashes the options and graph costs, the start of every key. */
function edgeLengthStateHeader(
  graph: Graph,
  costs: RoutingCostState,
  options: EdgeLengthOptions
): StateHash {
  const h = new StateHash();
  let flags = 0;
  if (options.includeNodeSizes === true) flags |= 1 << 0;
  if (options.enforceMinimumGap === true) flags |= 1 << 1;
  if (options.penalizeDirection === true) flags |= 1 << 2;
  h.byte(flags);
  h.float(graph.cellSize);
  h.float(costs.turn);
  h.float(costs.nonCenterPort);
  h.float(costs.crossing);
  return h;
}

/** Go's `edgeLengthStateNode`: hashes one placed node. */
function edgeLengthStateNode(h: StateHash, n: Node): void {
  const topLeft = n.topLeft as Point;
  h.id(n.id);
  h.float(topLeft.x);
  h.float(topLeft.y);
  h.float(n.width);
  h.float(n.height);
  for (const e of n.edges) h.id(e.id);
}

/**
 * Go's `placementEdgeLengthState`: the cache key of an EdgeLength evaluation of the graph's
 * present state, or 0 when a node has no position.
 */
export function placementEdgeLengthState(
  graph: Graph,
  costs: RoutingCostState,
  options: EdgeLengthOptions
): bigint {
  const h = edgeLengthStateHeader(graph, costs, options);
  for (const n of graph.nodes) {
    if (n.topLeft === undefined) return INVALID_EDGE_LENGTH_STATE;
    edgeLengthStateNode(h, n);
  }
  for (const ea of options.edgeAbductions ?? []) {
    h.id(ea.edge.id);
    if (ea.originallyFrom !== undefined) h.id(ea.originallyFrom.id);
    if (ea.originallyTo !== undefined) h.id(ea.originallyTo.id);
    if (ea.currentTo !== undefined) h.id(ea.currentTo.id);
    if (ea.currentFrom !== undefined) h.id(ea.currentFrom.id);
  }
  return h.value();
}

/**
 * Go's `EdgeLength`: the graph's placement cost. It may fill the graph's edge-length cache.
 */
export function edgeLength(graph: Graph, options: EdgeLengthOptions): number {
  const state = placementEdgeLengthState(graph, routingCosts(graph), options);
  if (state !== INVALID_EDGE_LENGTH_STATE) {
    const cached = lookupEdgeLengthCost(graph, state);
    if (cached !== undefined) return cached;
  }
  let totalSum = sumNodeEdgeLengths(graph, options);
  totalSum = addCrossingCost(totalSum, graph, graphEdgeCrossings(graph));
  if (state !== INVALID_EDGE_LENGTH_STATE) storeEdgeLengthCost(graph, state, totalSum);
  return totalSum;
}

/** Go's `addCrossingCost`: the one place where the crossing penalty joins the sum. */
function addCrossingCost(totalSum: number, graph: Graph, crossings: number): number {
  return totalSum + graphCrossingCost(graph) * crossings;
}

interface EdgeCenters {
  from: Point;
  to: Point;
}

/** Go's `countEdgeCrossingsExcludingSharedNodes`. */
function countEdgeCrossingsExcludingSharedNodes(
  edges: readonly Edge[],
  centers: readonly EdgeCenters[]
): number {
  let crossings = 0;
  for (let i = 0; i < edges.length - 1; i++) {
    const edge1 = edges[i] as Edge;
    const segment1 = centers[i] as EdgeCenters;
    for (let j = i + 1; j < edges.length; j++) {
      const edge2 = edges[j] as Edge;
      // Skip if edges share a common node
      if (
        edge1.from === edge2.from ||
        edge1.from === edge2.to ||
        edge1.to === edge2.from ||
        edge1.to === edge2.to
      ) {
        continue;
      }
      const segment2 = centers[j] as EdgeCenters;
      // Check if the segments between the endpoint centers cross
      if (segmentsCross(segment1.from, segment1.to, segment2.from, segment2.to)) crossings++;
    }
  }
  return crossings;
}

/** Go's `GraphEdgeCrossings`: crossings between edges that do not share a node. */
export function graphEdgeCrossings(graph: Graph): number {
  // Edges group by the container level of their ends; only edges of one level are compared.
  const groups = new Map<number, Edge[]>();
  for (const edge of graph.edges) {
    // Go skips an edge that lacks an end, as well as one whose end is not placed.
    const ends = edge as { from: Node | undefined; to: Node | undefined };
    if (ends.from?.topLeft === undefined || ends.to?.topLeft === undefined) continue;
    const fromLevel = containerLevel(edge.from);
    if (fromLevel !== containerLevel(edge.to)) continue;
    const group = groups.get(fromLevel);
    if (group === undefined) groups.set(fromLevel, [edge]);
    else group.push(edge);
  }

  let totalCrossings = 0;
  for (const edges of groups.values()) {
    const centers = edges.map((edge) => ({ from: center(edge.from), to: center(edge.to) }));
    totalCrossings += countEdgeCrossingsExcludingSharedNodes(edges, centers);
  }
  return totalCrossings;
}

/** Two containers of one container, of one size, that share neither a left edge nor a top edge. */
function isMisalignedPeerPair(n1: Node, n2: Node): boolean {
  if (!isContainerNode(n2) || effectiveContainer(n1) !== effectiveContainer(n2)) return false;
  if (n1.width !== n2.width || n1.height !== n2.height) return false;
  const a = n1.topLeft as Point;
  const b = n2.topLeft as Point;
  return a.x !== b.x && a.y !== b.y;
}

/** Go's `ContainerAlignmentCost`: misalignment between peer containers. */
export function containerAlignmentCost(graph: Graph): number {
  let l = 0;
  for (let i = 0; i < graph.nodes.length - 1; i++) {
    const n1 = graph.nodes[i] as Node;
    if (!isContainerNode(n1)) continue;
    for (let j = i + 1; j < graph.nodes.length; j++) {
      if (isMisalignedPeerPair(n1, graph.nodes[j] as Node)) l += graphNonCenterPortCost(graph);
    }
  }
  return l;
}
