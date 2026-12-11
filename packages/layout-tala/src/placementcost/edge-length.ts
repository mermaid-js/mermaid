// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/placementcost/edge_length.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/placementcost/edge_length.go (d2 411e9ce52):
// `EdgeLengthOptions`, `NodesEdgeLength`, `NodeEdgeLength`, `prepareNodeEdgeLength` and
// `evaluateNodeEdgeLength`, with `countLabeledEdgePairs`. The route and obstruction part is in
// `edge-route.ts`, the cluster penalties in `edge-cluster.ts`.
//
// What the port leaves out, all of it without effect on a value: Go's `scoringPoll` (the
// cancellation polling of a context, which the port has none of, D775), its pooled scratch
// (`edgeScratch`, `typedpool`), its sweep mode and early exit (they run only for a context that
// can be cancelled), and the ancestor chains and key sets that speed up `IsDescendantOf`.

// cspell:ignore sizeless

import { Orientation } from '../geo/orientation.ts';
import { getOpposite, isHorizontal, isVertical } from '../geo/orientation-methods.ts';
import type { Point } from '../geo/point.ts';
import { newPoint } from '../geo/point.ts';
import { COLUMN, ROW } from '../layoutgraph/cluster.ts';
import type { EdgeAbduction } from '../layoutgraph/cluster.ts';
import {
  directedEndpoints,
  hasLargeArrowheadLabel,
  hasTableColumn,
  isBetweenTableColumns,
  isDirected,
} from '../layoutgraph/edge-arrows.ts';
import type { Edge } from '../layoutgraph/edge.ts';
import { graphCrossingCost, graphTurnCost } from '../layoutgraph/graph-costs.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import {
  adjacent,
  containerDirection,
  distanceTo,
  effectiveContainer,
  isClusterVessel,
  isContainerNode,
  isTable,
  orientation,
} from '../layoutgraph/node-geometry.ts';
import { sortNodesById } from '../layoutgraph/node.ts';
import type { Node } from '../layoutgraph/node.ts';
import { axisScore } from './axis.ts';
import { clusterEndPenalties } from './edge-cluster.ts';
import type { DistanceSum } from './edge-cluster.ts';
import { sizedRouteEnds, scanRouteBlocking } from './edge-route.ts';
import type { RouteEnds } from './edge-route.ts';
import { EdgeView } from './edge-view.ts';
import type { EdgeLengthStatic } from './edge-view.ts';
import { flowContinuityCost } from './flow-continuity.ts';
import type { EdgeReplacements } from './flow-continuity.ts';
import {
  SIZELESS_DIRECTION_DELTA_FACTOR,
  compassAxisDelta,
  compassDelta,
  depth,
  directionCompass,
  distanceBetweenTableColumns,
  distanceToPoint,
  placementDistance,
} from './geometry.ts';
import { includingBounds, scoringNodeBounds } from './obstruction-bounds.ts';

/** Go's `EdgeLengthOptions`: which geometric penalties contribute to edge length. */
export interface EdgeLengthOptions {
  /**
   * Temporary endpoint ownership during placement. Unset (Go's nil slice) means the abductions
   * of the graph's clusters; an empty list means none.
   */
  edgeAbductions?: readonly EdgeAbduction[] | undefined;
  /** Measure distances between node boundaries instead of origins. */
  includeNodeSizes?: boolean;
  /** Penalize connected nodes that are too close together. */
  enforceMinimumGap?: boolean;
  /** Add cost when an edge departs from its preferred direction. */
  penalizeDirection?: boolean;
}

/**
 * What `prepareNodeEdgeLength` works out for one node: the replacements of its edges' ends, the
 * counts of labeled edges and the direction policy. Go keeps these in a pooled `edgeScratch`.
 */
export interface EdgePrep extends EdgeReplacements {
  /** Go's `labelCounts`: for each labeled edge, how many labeled edges share its ends. */
  labelCounts: number[];
  setup: EdgeLengthStatic;
}

/** Go's `NodesEdgeLength`: the edge-length cost rooted at each node, summed in order. */
export function nodesEdgeLength(nodes: readonly Node[], options: EdgeLengthOptions): number {
  let result = 0;
  for (const node of nodes) result += nodeEdgeLength(node, options);
  return result;
}

/** Go's `NodeEdgeLength`: the incident-edge cost rooted at `node`. */
export function nodeEdgeLength(node: Node, options: EdgeLengthOptions): number {
  return evaluateNodeEdgeLength(node, options, prepareNodeEdgeLength(node, options));
}

/** The abductions to look at: the options', or those of the graph's clusters by vessel id. */
function abductionsOf(node: Node, options: EdgeLengthOptions): readonly EdgeAbduction[] {
  if (options.edgeAbductions !== undefined) return options.edgeAbductions;
  const graph = node.graph as Graph;
  const vessels = [...graph.clusters.keys()];
  // Vessels have distinct ids, so the ascending order is unique.
  sortNodesById(vessels);
  const abductions: EdgeAbduction[] = [];
  for (const vessel of vessels) {
    abductions.push(
      ...(graph.clusters.get(vessel) as { edgeAbductions: EdgeAbduction[] }).edgeAbductions
    );
  }
  return abductions;
}

/**
 * The nodes that replace the two ends of an edge: an abducted edge ends at the container child
 * it came from. The first abduction that is not used yet and joins the two nodes (in either
 * direction) is used up.
 */
function abductedEnds(
  node: Node,
  adjacentNode: Node,
  abductions: readonly EdgeAbduction[],
  used: boolean[]
): { nodeReplacement: Node; adjacentReplacement: Node } {
  let nodeReplacement = node;
  let adjacentReplacement = adjacentNode;
  for (let j = 0; j < abductions.length; j++) {
    if (used[j] === true) continue;
    const abduction = abductions[j] as EdgeAbduction;
    if (abduction.currentFrom === node && abduction.currentTo === adjacentNode) {
      used[j] = true;
      adjacentReplacement = abduction.originallyTo ?? adjacentReplacement;
      nodeReplacement = abduction.originallyFrom ?? nodeReplacement;
      break;
    }
    if (abduction.currentFrom === adjacentNode && abduction.currentTo === node) {
      used[j] = true;
      adjacentReplacement = abduction.originallyFrom ?? adjacentReplacement;
      nodeReplacement = abduction.originallyTo ?? nodeReplacement;
      break;
    }
  }
  return { nodeReplacement, adjacentReplacement };
}

/** The nodes that stand in for the two ends of each of the node's edges. */
function endpointReplacements(
  node: Node,
  abductions: readonly EdgeAbduction[],
  includeSizes: boolean
): EdgeReplacements {
  const used: boolean[] = abductions.map(() => false);
  const nRepl: Node[] = [];
  const aRepl: Node[] = [];
  for (const e of node.edges) {
    const adjacentNode = adjacent(node, e);
    // These are sometimes replaced by container children.
    const ends = includeSizes
      ? abductedEnds(node, adjacentNode, abductions, used)
      : { nodeReplacement: node, adjacentReplacement: adjacentNode };
    nRepl.push(ends.nodeReplacement);
    aRepl.push(ends.adjacentReplacement);
  }
  return { nRepl, aRepl };
}

/** The target that more than two labeled edges of the node share, and which way they point. */
function multiLabelDirection(node: Node, repl: EdgeReplacements): Orientation | undefined {
  const edgeCounts = new Map<Node, number>();
  const fromCounts = new Map<Node, number>();
  let multiLabelNode: Node | undefined;
  node.edges.forEach((e, i) => {
    const nodeReplacement = repl.nRepl[i] as Node;
    // If this node is a container and the replacement is a child, the edge is not connected.
    if (nodeReplacement !== node) return;
    const adjacentReplacement = repl.aRepl[i] as Node;
    if (adjacentReplacement !== adjacent(node, e)) return;
    if (e.label === undefined || adjacentReplacement === nodeReplacement) return;
    const total = (edgeCounts.get(adjacentReplacement) ?? 0) + 1;
    edgeCounts.set(adjacentReplacement, total);
    const semantic = directedEndpoints(e);
    const from = semantic !== undefined ? semantic.from : e.from;
    if (from === node)
      fromCounts.set(adjacentReplacement, (fromCounts.get(adjacentReplacement) ?? 0) + 1);
    if (total > 2) multiLabelNode = adjacentReplacement;
  });
  if (multiLabelNode === undefined) return undefined;
  // If more edges are from this node to the target, use Left orientation; else Right.
  const fromCount = fromCounts.get(multiLabelNode) ?? 0;
  const total = edgeCounts.get(multiLabelNode) ?? 0;
  return fromCount > Math.trunc(total / 2) ? Orientation.Left : Orientation.Right;
}

/** Go's direction policy of `prepareNodeEdgeLength`. */
function directionPolicy(
  node: Node,
  options: EdgeLengthOptions,
  repl: EdgeReplacements
): EdgeLengthStatic {
  const includeSizes = options.includeNodeSizes === true;
  let direction = containerDirection(node);
  let directionFactor = 0;
  if (options.penalizeDirection !== true) return { direction, directionFactor };
  if (direction !== Orientation.NONE) {
    // heavily weight specified direction with sizes
    return { direction, directionFactor: includeSizes ? 6 : 1.5 };
  }
  if (isTable(node)) {
    direction = Orientation.Right;
    directionFactor = 0.5;
  } else {
    const multi = includeSizes ? multiLabelDirection(node, repl) : undefined;
    if (multi !== undefined) {
      direction = multi;
      directionFactor = 10;
    } else {
      // Default to bottom right if no multiple labeled edges.
      direction = Orientation.BottomRight;
      directionFactor = 0.3;
    }
  }
  if (isClusterVessel(node)) {
    directionFactor = 0.2;
    const arrangement = (node.graph as Graph).clusters.get(node)?.arrangement;
    if (arrangement === ROW) direction = Orientation.Bottom;
    else if (arrangement === COLUMN) direction = Orientation.Right;
  }
  return { direction, directionFactor };
}

/**
 * Go's `countLabeledEdgePairs`: for each labeled incident edge (counted only when sizes are
 * included), the number of labeled incident edges whose endpoint replacements have the same
 * pair of ids.
 */
function countLabeledEdgePairs(
  node: Node,
  repl: EdgeReplacements,
  includeSizes: boolean
): number[] {
  const counts: number[] = node.edges.map(() => 0);
  if (!includeSizes) return counts;
  const keys = node.edges.map((e, i) =>
    e.label === undefined
      ? undefined
      : `${(repl.nRepl[i] as Node).id}:${(repl.aRepl[i] as Node).id}`
  );
  const totals = new Map<string, number>();
  for (const key of keys) {
    if (key !== undefined) totals.set(key, (totals.get(key) ?? 0) + 1);
  }
  keys.forEach((key, i) => {
    if (key !== undefined) counts[i] = totals.get(key) as number;
  });
  return counts;
}

/** Go's `prepareNodeEdgeLength`: what `evaluateNodeEdgeLength` reads from the topology. */
export function prepareNodeEdgeLength(node: Node, options: EdgeLengthOptions): EdgePrep {
  const includeSizes = options.includeNodeSizes === true;
  const repl = endpointReplacements(node, abductionsOf(node, options), includeSizes);
  const setup = directionPolicy(node, options, repl);
  return { ...repl, setup, labelCounts: countLabeledEdgePairs(node, repl, includeSizes) };
}

/** The distance between the edge's two ends (Go's `distance` before any penalty). */
function baseDistance(view: EdgeView, ends: RouteEnds): number {
  const { node, edge, includeSizes } = view;
  const a = view.nodeReplacement;
  const b = view.adjacentReplacement;
  const graph = node.graph as Graph;
  if (includeSizes && hasTableColumn(edge)) {
    const from = node !== edge.from ? b : a;
    const to = node !== edge.from ? a : b;
    return distanceBetweenTableColumns(graph, edge, from, to);
  }
  if (a.cluster !== undefined || b.cluster !== undefined) {
    // Use the vessel of the cluster, otherwise during node placement a connected node jumps
    // back and forth between optimizing each one.
    return a.cluster !== undefined
      ? placementDistance(a.cluster.vessel, b, includeSizes)
      : placementDistance((b.cluster as { vessel: Node }).vessel, a, includeSizes);
  }
  if (ends.isDiagonal) {
    // the distance is the sum of that L shape
    const corner = newPoint(ends.nodeVal.x, ends.adjacentVal.y);
    let distance =
      distanceToPoint(a, corner, includeSizes) + distanceToPoint(b, corner, includeSizes);
    if (includeSizes) distance += graphTurnCost(graph);
    return distance;
  }
  return placementDistance(a, b, includeSizes);
}

/** Two containers of about one size want alignment on a side or the center. */
function containerAlignmentPenalty(view: EdgeView): number {
  const { node, adjacentNode } = view;
  const graph = node.graph as Graph;
  const a = node.topLeft as Point;
  const b = adjacentNode.topLeft as Point;
  let penalty = 0;
  // If the widths are roughly equal in size, we want alignment on either one of the sides or
  // the center.
  if (
    Math.min(node.width, adjacentNode.width) > Math.max(node.width, adjacentNode.width) * 0.75 &&
    a.x !== b.x &&
    a.x + node.width !== b.x + adjacentNode.width &&
    (a.x + node.width) / 2 !== (b.x + adjacentNode.width) / 2
  ) {
    penalty = graphTurnCost(graph);
  }
  if (
    Math.min(node.height, adjacentNode.height) >
      Math.max(node.height, adjacentNode.height) * 0.75 &&
    a.y !== b.y &&
    a.y + node.height !== b.y + adjacentNode.height &&
    (a.y + node.height) / 2 !== (b.y + adjacentNode.height) / 2
  ) {
    penalty = graphTurnCost(graph);
  }
  return penalty;
}

/** The penalty for a blocked best route. */
function passThroughCost(view: EdgeView, ends: RouteEnds, alternateRouteBlocked: boolean): number {
  const turn = graphTurnCost(view.node.graph as Graph);
  const clustered =
    view.nodeReplacement.cluster !== undefined || view.adjacentReplacement.cluster !== undefined;
  // Penalize deeply for obstructing a cluster.
  if (clustered) return turn * 2;
  // When it is diagonal, the shortest route would have been an L shape, so turning it into an
  // S shape is only one extra turn.
  if (ends.isDiagonal) return turn;
  if (ends.isSemiDiagonal) return alternateRouteBlocked ? turn * 2 : turn;
  // When it is straight, it takes two extra turns to get around the obstruction.
  return turn * 2;
}

/** The obstruction and cluster penalties of an edge that is not between table columns. */
function routePenalties(sum: DistanceSum, view: EdgeView, ends: RouteEnds): void {
  const graph = view.node.graph as Graph;
  const a = view.nodeReplacement;
  const b = view.adjacentReplacement;
  const bounds = includingBounds(scoringNodeBounds(a), scoringNodeBounds(b));
  const blocking = scanRouteBlocking(view, ends, bounds);
  if (blocking.bestRouteBlocked) {
    sum.distance += passThroughCost(view, ends, blocking.alternateRouteBlocked);
  }
  const badClusterArrangementPenalty = graphTurnCost(graph);
  if (a.cluster !== undefined) {
    clusterEndPenalties(sum, graph, a, b, view.edgeDirection(), badClusterArrangementPenalty);
  }
  if (b.cluster !== undefined) {
    clusterEndPenalties(sum, graph, b, a, view.edgeDirection(), badClusterArrangementPenalty);
  }
}

const EAST: ReadonlySet<Orientation> = new Set([
  Orientation.BottomRight,
  Orientation.Right,
  Orientation.TopRight,
]);
const WEST: ReadonlySet<Orientation> = new Set([
  Orientation.BottomLeft,
  Orientation.Left,
  Orientation.TopLeft,
]);

/** The column index at the far end of `e` from `table`. */
function otherColumnIndex(e: Edge, table: Node): number {
  return (e.from === table ? e.toTableColumnIndex : e.fromTableColumnIndex) as number;
}

const TABLE_ABOVE: ReadonlySet<Orientation> = new Set([
  Orientation.TopRight,
  Orientation.Top,
  Orientation.TopLeft,
]);
const TABLE_BELOW: ReadonlySet<Orientation> = new Set([
  Orientation.BottomRight,
  Orientation.Bottom,
  Orientation.BottomLeft,
]);

/** The two table edges run to the same side, so their columns can cross. */
function onSameSide(edgeDir: Orientation, otherEdgeDirection: Orientation): boolean {
  if (EAST.has(edgeDir)) return EAST.has(otherEdgeDirection);
  return WEST.has(edgeDir) && WEST.has(otherEdgeDirection);
}

/**
 * The other table's column is on the wrong side of ours for the direction it lies in: higher
 * when that table is below, lower when it is above.
 */
function columnsCross(directionToOther: Orientation, otherIndex: number, columnIndex: number) {
  if (TABLE_ABOVE.has(directionToOther)) return otherIndex < columnIndex;
  if (TABLE_BELOW.has(directionToOther)) return otherIndex > columnIndex;
  return false;
}

/** Edges between table columns cost more when they cross another such edge. */
function tableCrossingPenalty(sum: DistanceSum, view: EdgeView): void {
  const { edge } = view;
  const graph = view.node.graph as Graph;
  const a = view.nodeReplacement;
  const b = view.adjacentReplacement;
  const columnIndex = (
    a === edge.from ? edge.toTableColumnIndex : edge.fromTableColumnIndex
  ) as number;
  for (const e2 of b.edges) {
    if (!isBetweenTableColumns(e2)) continue;
    const otherTable = adjacent(b, e2);
    // The other table has to be on the same side as us for this crossing calculation to matter.
    if (!onSameSide(view.edgeDirection(), orientation(otherTable, b))) continue;
    const otherIndex = otherColumnIndex(e2, otherTable);
    if (columnsCross(orientation(a, otherTable), otherIndex, columnIndex)) {
      sum.distance += graphCrossingCost(graph);
    }
  }
}

/** Where a cluster edge's direction is read: diagonals count as the side of `direction`. */
function coalesceForClusters(direction: Orientation, used: Orientation): Orientation {
  switch (direction) {
    case Orientation.Left:
      return used === Orientation.TopLeft || used === Orientation.BottomLeft
        ? Orientation.Left
        : used;
    case Orientation.Right:
      return used === Orientation.TopRight || used === Orientation.BottomRight
        ? Orientation.Right
        : used;
    case Orientation.Top:
      return used === Orientation.TopLeft || used === Orientation.TopRight ? Orientation.Top : used;
    case Orientation.Bottom:
      return used === Orientation.BottomLeft || used === Orientation.BottomRight
        ? Orientation.Bottom
        : used;
    case Orientation.TopLeft:
    case Orientation.TopRight:
    case Orientation.BottomLeft:
    case Orientation.BottomRight:
    case Orientation.NONE:
      return used;
  }
}

/** The penalty for an edge that departs from the preferred direction. */
function directionPenaltyCost(
  view: EdgeView,
  setup: EdgeLengthStatic,
  compass: number
): number | undefined {
  const { node, edge, includeSizes } = view;
  const a = view.nodeReplacement;
  const b = view.adjacentReplacement;
  // Add a penalty according to edge direction.
  let outerNode = a;
  if (a.container !== b.container && depth(a) > depth(b)) outerNode = b;
  if (!isDirected(edge) && containerDirection(outerNode) === Orientation.NONE) return undefined;

  let edgeDir = view.edgeDirection();
  const semantic = directedEndpoints(edge);
  const from = semantic !== undefined ? semantic.from : edge.from;
  if (from === node) edgeDir = getOpposite(edgeDir);

  let directionUsed = edgeDir;
  // For clusters, we care more about alignment in the center than the compass direction, so
  // diagonal directions coalesce to the same direction.
  if (a.cluster !== undefined || b.cluster !== undefined) {
    directionUsed = coalesceForClusters(setup.direction, directionUsed);
  }

  let dirDelta = Math.abs(compassDelta(compass, directionCompass(directionUsed)));
  if (!isDirected(edge)) {
    // If there is a container direction set, also apply to bidirectional edges, using
    // compassAxisDelta for most of the weight and still slightly preferring the edge direction
    // as defined. This way `direction:right; a <-> b` weights layout [a]<->[b] slightly better
    // than [b]<->[a].
    dirDelta =
      0.1 * dirDelta + 0.9 * Math.abs(compassAxisDelta(compass, directionCompass(directionUsed)));
  }
  const graph = node.graph as Graph;
  const baseCost = includeSizes ? graph.cellSize : 1;
  return setup.directionFactor * dirDelta * baseCost * SIZELESS_DIRECTION_DELTA_FACTOR;
}

/** The penalty for the label of an edge, when sizes are included. */
function labelPenalty(
  view: EdgeView,
  prep: EdgePrep,
  index: number,
  options: EdgeLengthOptions
): number {
  const { edge } = view;
  const graph = view.node.graph as Graph;
  if (hasLargeArrowheadLabel(edge)) {
    return isHorizontal(view.edgeDirection()) ? 0 : 10 * graphTurnCost(graph);
  }
  if (edge.label === undefined) return 0;
  if (options.penalizeDirection === true && isVertical(prep.setup.direction)) return 0;
  // With two vertical edges a label can go on each side without obstructing each other.
  const count = prep.labelCounts[index] as number;
  if (count > 2 && !isHorizontal(view.edgeDirection())) {
    // penalize labeled edges with many duplicates if they are not horizontal
    return count * graphTurnCost(graph);
  }
  return 0;
}

/** Where the edge runs; `undefined` when the two ends overlap and the edge does not count. */
function routeEndsOf(view: EdgeView): RouteEnds | undefined {
  if (!view.includeSizes) {
    return {
      nodeVal: view.nodeReplacement.topLeft as Point,
      adjacentVal: view.adjacentReplacement.topLeft as Point,
      isDiagonal: false,
      isSemiDiagonal: false,
    };
  }
  const edgeDir = view.edgeDirection();
  // This is okay: the nodes overlap.
  return edgeDir === Orientation.NONE ? undefined : sizedRouteEnds(view, edgeDir);
}

/** Both ends are containers of one container. */
function areContainerPeers(node: Node, adjacentNode: Node): boolean {
  return (
    isContainerNode(node) &&
    isContainerNode(adjacentNode) &&
    effectiveContainer(node) === effectiveContainer(adjacentNode)
  );
}

/**
 * The cost of one edge of the node, or `undefined` when the edge does not count (its far end is
 * not placed yet, or the two ends overlap).
 */
function edgeCost(
  node: Node,
  index: number,
  prep: EdgePrep,
  options: EdgeLengthOptions
): number | undefined {
  const includeSizes = options.includeNodeSizes === true;
  const e = node.edges[index] as Edge;
  const adjacentNode = adjacent(node, e);
  // Used during initialization and when adjacent is an outer container.
  if (adjacentNode.topLeft === undefined) return undefined;
  const view = new EdgeView(
    node,
    adjacentNode,
    e,
    prep.nRepl[index] as Node,
    prep.aRepl[index] as Node,
    includeSizes
  );
  const ends = routeEndsOf(view);
  if (ends === undefined) return undefined;

  const sum: DistanceSum = { distance: baseDistance(view, ends) };
  if (includeSizes && areContainerPeers(node, adjacentNode)) {
    sum.distance += containerAlignmentPenalty(view);
  }
  if (includeSizes && !isBetweenTableColumns(e)) routePenalties(sum, view, ends);
  if (includeSizes && isBetweenTableColumns(e)) tableCrossingPenalty(sum, view);

  // If the distance is less than the minimum gap (and it is enforced), do not reward that.
  const enforced = includeSizes && options.enforceMinimumGap === true;
  sum.distance = Math.max(sum.distance, enforced ? (node.graph as Graph).cellSize : 0);

  if (options.penalizeDirection === true) {
    const penalty = directionPenaltyCost(view, prep.setup, directionCompass(prep.setup.direction));
    if (penalty !== undefined) sum.distance += penalty;
  }
  if (includeSizes) sum.distance += labelPenalty(view, prep, index, options);
  return sum.distance;
}

/** The pull toward the nearest of the node's `near` nodes. */
function nearsDistance(node: Node, includeSizes: boolean): number {
  // We do not care about getting as close as possible to all nears, we just want to get close
  // to one of them. Nears are symmetrical, so they end up clustering together.
  let minDistanceToNear = Infinity;
  for (const near of node.nears) {
    // Not initialized.
    if (near.topLeft === undefined) {
      minDistanceToNear = 0;
      continue;
    }
    minDistanceToNear = Math.min(minDistanceToNear, distanceTo(node, near, includeSizes));
  }
  return minDistanceToNear;
}

/** The cost of a node's distance from its herd fence. */
function herdDistance(node: Node): number {
  const herd = node.herdAssignment;
  if (herd === undefined) return 0;
  const topLeft = node.topLeft as Point;
  let d = 0;
  switch (herd.orientation) {
    case Orientation.Bottom:
      d = herd.val - (topLeft.y + node.height);
      break;
    case Orientation.Top:
      d = topLeft.y - herd.val;
      break;
    case Orientation.Left:
      d = topLeft.x - herd.val;
      break;
    case Orientation.Right:
      d = herd.val - (topLeft.x + node.width);
      break;
    case Orientation.TopLeft:
    case Orientation.TopRight:
    case Orientation.BottomLeft:
    case Orientation.BottomRight:
    case Orientation.NONE:
      break;
  }
  return d;
}

/** Go's `evaluateNodeEdgeLength`: the incident-edge cost of `node`, with `prep` of its topology. */
export function evaluateNodeEdgeLength(
  node: Node,
  options: EdgeLengthOptions,
  prep: EdgePrep
): number {
  const includeSizes = options.includeNodeSizes === true;
  const graph = node.graph as Graph;
  let totalDistance = 0;
  for (let i = 0; i < node.edges.length; i++) {
    const distance = edgeCost(node, i, prep, options);
    if (distance !== undefined) totalDistance += distance;
  }

  if (node.nears.size > 0) totalDistance += nearsDistance(node, includeSizes);

  if (node.herdAssignment !== undefined && includeSizes) {
    const d = herdDistance(node);
    if (d >= 0) totalDistance += d;
    // extra penalty since it makes all other sheep further from the herd fence
    else totalDistance -= d - graph.cellSize;
  }

  // add a penalty for common uncle siblings not being aligned
  const siblings = graph.commonUncleSiblings?.get(node);
  if (siblings !== undefined) {
    const cost = includeSizes ? graph.cellSize : 1;
    totalDistance += cost * (1 - axisScore(siblings)) * (siblings.length - 1);
  }

  if (includeSizes) totalDistance += flowContinuityCost(node, prep);
  return totalDistance;
}
