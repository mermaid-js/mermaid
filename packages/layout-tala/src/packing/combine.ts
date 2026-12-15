// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/packing/combine.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/packing/combine.go (d2 411e9ce52):
// `CombineSubgraphs`. The edge snapshot is in combine-edge.ts, `componentNearCandidates` in
// combine-near.ts and binpack.go's `subgraphPadding` and `subgraphSquareDampener` in
// binpack-constants.ts.

import type { Box } from '../geo/box.ts';
import { boxesOverlap } from '../geo/box.ts';
import { newPoint } from '../geo/point.ts';
import type { Point } from '../geo/point.ts';
import { pow, round } from '../go-math/index.ts';
import { GoPanic } from '../go-runtime/panic.ts';
import { isOutside } from '../label/geometry.ts';
import { positionFromString } from '../label/position.ts';
import type { Position } from '../label/position.ts';
import { boundingBox } from '../layoutgraph/bounds.ts';
import type { Edge } from '../layoutgraph/edge.ts';
import { CONTAINER_PADDING } from '../layoutgraph/geometry-gaps.ts';
import type { Label } from '../layoutgraph/label.ts';
import { addNodeUnchecked, newGraph } from '../layoutgraph/graph.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { appendDescendantNodesGuarded } from '../layoutgraph/graph-walk.ts';
import { labelledBoundingBoxValues, needsAutomaticCaptionRoom } from '../layoutgraph/node-fit.ts';
import { doesOverlap, moveNodeWithChildren } from '../layoutgraph/node-overlap.ts';
import type { Node } from '../layoutgraph/node.ts';
import { copyEntitiesFrom, graphArea } from '../layoutgraph/graph-placement.ts';
import { graphAddEdge } from '../layoutgraph/layout-abductions.ts';
import { graphHasFixedNode } from '../layoutgraph/node-fit-placement.ts';
import type { RunContext } from '../layoutgraph/run-context.ts';
import { UNBOUNDED_WORK } from '../layoutgraph/work.ts';
import {
  MAX_ENGINE_EDGES,
  MAX_ENGINE_NODES,
  MAX_ENGINE_ROUTE_POINTS,
  MAX_ENGINE_WORK_UNITS,
  WorkGuard,
} from '../limits/work.ts';
import { sortSlice } from '../go-sort/index.ts';
import { SUBGRAPH_PADDING, SUBGRAPH_SQUARE_DAMPENER } from './binpack-constants.ts';
import { captureCombineEdge, restoreCombineEdge } from './combine-edge.ts';
import type { CombineEdgeSnapshot } from './combine-edge.ts';
import { componentNearCandidates } from './combine-near.ts';
import { restoreCombineNodePositions, snapshotCombineNodePositions } from './combine-snapshot.ts';
import { captionTile } from './score.ts';
import { validate, validateSubgraphCombination } from '../layoutgraph/topology-preflight.ts';

/** The outside label positions on a top or bottom face. */
const TOP_OR_BOTTOM_CAPTIONS: ReadonlySet<Position> = new Set(
  [
    'OUTSIDE_TOP_LEFT',
    'OUTSIDE_TOP_CENTER',
    'OUTSIDE_TOP_RIGHT',
    'OUTSIDE_BOTTOM_LEFT',
    'OUTSIDE_BOTTOM_CENTER',
    'OUTSIDE_BOTTOM_RIGHT',
  ].map(positionFromString)
);

/** What `CombineSubgraphs` collects before it moves anything. */
interface Collected {
  allNodes: Node[];
  edgeSnapshots: Map<Edge, CombineEdgeSnapshot>;
  hasNears: boolean;
}

/** Go's `collectGraph` closure's locals, kept across the graphs. */
interface Collecting extends Collected {
  uniqueNodes: Set<Node>;
  routePointCapacity: number;
}

/** Part of Go's `collectGraph`: the graph's nodes not seen before, under the node limit. */
function collectNodes(c: Collecting, graph: Graph, guard: WorkGuard): void {
  for (const node of graph.nodes) {
    guard.step();
    if (c.uniqueNodes.has(node)) continue;
    c.uniqueNodes.add(node);
    if (c.uniqueNodes.size > MAX_ENGINE_NODES) {
      throw new Error(`TALA CombineSubgraphs unique node count exceeds limit ${MAX_ENGINE_NODES}`);
    }
    c.allNodes.push(node);
    c.hasNears = c.hasNears || node.nears.size > 0;
  }
}

/** Part of Go's `collectGraph`: snapshots of the graph's edges not seen before, under limits. */
function collectEdges(c: Collecting, graph: Graph, guard: WorkGuard): void {
  for (const edge of graph.edges) {
    guard.step();
    if (c.edgeSnapshots.has(edge)) continue;
    if (c.edgeSnapshots.size >= MAX_ENGINE_EDGES) {
      throw new Error(`TALA CombineSubgraphs unique edge count exceeds limit ${MAX_ENGINE_EDGES}`);
    }
    // Go counts the slice's capacity; an array has none to spare (D777).
    const capacity = edge.points.length;
    if (capacity > MAX_ENGINE_ROUTE_POINTS - c.routePointCapacity) {
      throw new Error(
        `TALA CombineSubgraphs route point count exceeds limit ${MAX_ENGINE_ROUTE_POINTS}`
      );
    }
    c.routePointCapacity += capacity;
    edge.points.forEach(() => guard.step());
    c.edgeSnapshots.set(edge, captureCombineEdge(edge));
  }
}

/** Go's `collectGraph` closure, run over the master graph and then every subgraph. */
function collectGraphs(graphs: readonly Graph[], guard: WorkGuard): Collected {
  const c: Collecting = {
    allNodes: [],
    uniqueNodes: new Set<Node>(),
    edgeSnapshots: new Map<Edge, CombineEdgeSnapshot>(),
    routePointCapacity: 0,
    hasNears: false,
  };
  for (const graph of graphs) {
    collectNodes(c, graph, guard);
    collectEdges(c, graph, guard);
  }
  return { allNodes: c.allNodes, edgeSnapshots: c.edgeSnapshots, hasNears: c.hasNears };
}

/** The packing in progress: Go's locals of `CombineSubgraphs`. */
interface CombineState {
  master: Graph;
  combined: Graph;
  guard: WorkGuard;
  hasNears: boolean;
  ancestorObstacles: readonly Box[];
  combinedTL: Point;
  combinedBR: Point;
  candidatePoints: Point[];
}

/** A graph's corners, as `Graph.BoundingBox` gives them; Go dereferences them unchecked. */
function graphCorners(graph: Graph): { graphTL: Point; graphBR: Point } {
  const bounds = boundingBox(graph);
  if (bounds === undefined) throw new GoPanic('TALA CombineSubgraphs found an unplaced node');
  return { graphTL: bounds.tl, graphBR: bounds.br };
}

function appendSubgraphNodes(
  state: CombineState,
  graph: Graph,
  offsetX: number,
  offsetY: number,
  move: boolean
): void {
  const { guard, combined } = state;
  for (const n of graph.nodes) {
    guard.step();
    if (move) moveNodeWithChildren(n, offsetX, offsetY);
    addNodeUnchecked(combined, n);
    for (const child of appendDescendantNodesGuarded(state.master, [], n, true, UNBOUNDED_WORK)) {
      guard.step();
      addNodeUnchecked(combined, child);
    }
  }
}

/** Adds the graph's nodes, their descendants in the master graph, and its edges. */
function addToCombined(state: CombineState, graph: Graph, offsetX: number, offsetY: number): void {
  appendSubgraphNodes(state, graph, offsetX, offsetY, true);
  const { guard, combined } = state;
  for (const edge of graph.edges) {
    guard.step();
    for (const point of edge.points) {
      guard.step();
      point.x += offsetX;
      point.y += offsetY;
    }
    graphAddEdge(combined, edge);
  }
}

/** The graph's new candidate points (at 1, 2, 3, with and without the subgraph padding). */
function pushCorners(
  state: CombineState,
  graphTL: Point,
  graphBR: Point,
  top: number,
  left: number
): void {
  //  ┌───┐ 1
  //  │ g │
  //  └───┘ 2
  //  3
  state.candidatePoints.push(
    newPoint(graphBR.x, top),
    newPoint(graphBR.x, graphBR.y),
    newPoint(left, graphBR.y),
    newPoint(graphBR.x + SUBGRAPH_PADDING, top),
    newPoint(graphBR.x + SUBGRAPH_PADDING, graphBR.y),
    newPoint(left, graphBR.y + SUBGRAPH_PADDING)
  );
}

/** The first subgraph holds every fixed node and stays where it is. */
function placeFixedGraph(state: CombineState, firstGraph: Graph): void {
  const { graphTL, graphBR } = graphCorners(firstGraph);
  state.combinedTL = graphTL;
  appendSubgraphNodes(state, firstGraph, 0, 0, false);
  const { guard, combined } = state;
  for (const edge of firstGraph.edges) {
    guard.step();
    graphAddEdge(combined, edge);
  }
  state.combinedBR.x = Math.max(state.combinedBR.x, graphBR.x);
  state.combinedBR.y = Math.max(state.combinedBR.y, graphBR.y);
  pushCorners(state, graphTL, graphBR, 0, 0);
}

/**
 * The free corners around wide captions are usable packing positions. In a frame of
 * independent tiles, an automatic caption still needs room to choose its side after packing.
 */
function usesCompactCorners(state: CombineState, graphs: readonly Graph[]): boolean {
  const top = state.master.containers.get(undefined) ?? [];
  if (graphs.length <= 1 || top.length !== 1) return false;
  const frame = top[0] as Node;
  const children = state.master.containers.get(frame) ?? [];
  if (children.length !== graphs.length) return false;
  state.guard.add(children.length);
  return needsAutomaticCaptionRoom(frame, children);
}

function hasTrimOutsideLabel(n: Node): boolean {
  const label = n.label;
  return label !== undefined && label.positionFixed && isOutside(label.position);
}

function canTrimCaptionNode(n: Node): boolean {
  return captionTile(n) && n.fixedTopLeft === undefined && hasTrimOutsideLabel(n);
}

/**
 * Proposes corners along a lone caption tile's face. The overhang across it stays in the exact
 * bounds that fit and collision scoring use.
 */
function trimCaptionCorners(graph: Graph, graphTL: Point, graphBR: Point): void {
  if (graph.nodes.length !== 1) return;
  const n = graph.nodes[0] as Node;
  if (!canTrimCaptionNode(n)) return;
  const body: Node = { ...n, label: undefined };
  const { tl, br } = labelledBoundingBoxValues(body, [body], true);
  if (TOP_OR_BOTTOM_CAPTIONS.has((n.label as Label).position)) {
    graphTL.x = round(tl.x);
    graphBR.x = round(br.x);
  } else {
    graphTL.y = round(tl.y);
    graphBR.y = round(br.y);
  }
}

/** Part of Go's trial placement: whether the moved node overlaps a combined node. */
function overlapsCombined(state: CombineState, node: Node): boolean {
  for (const otherNode of state.combined.nodes) {
    state.guard.step();
    if (doesOverlap(node, otherNode)) return true;
  }
  return false;
}

/** Part of Go's trial placement: how many ancestor obstacles the moved node overlaps. */
function countAncestorOverlaps(state: CombineState, node: Node): number {
  let count = 0;
  for (const o of state.ancestorObstacles) {
    state.guard.step();
    const topLeft = o.topLeft as Point;
    if (topLeft.x === -CONTAINER_PADDING && topLeft.y === -CONTAINER_PADDING) continue;
    if (boxesOverlap(node, o)) count++;
  }
  return count;
}

/** Whether the graph, moved by the offset, collides; and how many ancestor obstacles it hits. */
function trialPlacement(
  state: CombineState,
  graph: Graph,
  offsetX: number,
  offsetY: number
): { collides: boolean; ancestorOverlaps: number } {
  const guard = state.guard;
  let collides = false;
  let ancestorOverlaps = 0;
  for (const node of graph.nodes) {
    guard.step();
    moveNodeWithChildren(node, offsetX, offsetY);
    collides = overlapsCombined(state, node);
    if (!collides) ancestorOverlaps += countAncestorOverlaps(state, node);
    moveNodeWithChildren(node, -offsetX, -offsetY);
    if (collides) break;
  }
  return { collides, ancestorOverlaps };
}

/** The best candidate point for one graph: Go's candidate loop. */
interface Best {
  point: Point;
  index: number;
}

function chooseCandidate(
  state: CombineState,
  graph: Graph,
  candidates: readonly Point[],
  corners: { graphTL: Point; graphBR: Point },
  nearCenter: Point | undefined
): Best {
  const { graphTL, graphBR } = corners;
  let minDistance = Infinity;
  let minCost = Infinity;
  let minOverlaps = Number.MAX_SAFE_INTEGER;
  // Place the first graph at (0,0), so that the combined top left is always there.
  const best: Best = { point: newPoint(0, 0), index: -1 };
  for (let i = 0; i < candidates.length; i++) {
    state.guard.step();
    const candidatePoint = candidates[i] as Point;
    // Points relative to the graph's top left are now relative to the candidate point.
    const offsetX = candidatePoint.x - graphTL.x;
    const offsetY = candidatePoint.y - graphTL.y;
    const { collides, ancestorOverlaps } = trialPlacement(state, graph, offsetX, offsetY);
    if (collides) continue;
    if (ancestorOverlaps > minOverlaps) continue;
    // The combined width grows only if the candidate point plus the graph's width is wider.
    let newWidth = Math.max(state.combinedBR.x, candidatePoint.x + (graphBR.x - graphTL.x));
    let newHeight = Math.max(state.combinedBR.y, candidatePoint.y + (graphBR.y - graphTL.y));
    // A near target can be above or left of the diagram origin.
    if (state.hasNears) {
      newWidth -= Math.min(state.combinedTL.x, candidatePoint.x);
      newHeight -= Math.min(state.combinedTL.y, candidatePoint.y);
    }
    // The area, plus the squared deviation from a square (to match the area's unit).
    const cost = newWidth * newHeight + pow(newWidth - newHeight, 2.0) * SUBGRAPH_SQUARE_DAMPENER;
    let distance = 0;
    if (nearCenter !== undefined) {
      const dx = candidatePoint.x - nearCenter.x;
      const dy = candidatePoint.y - nearCenter.y;
      distance = dx * dx + dy * dy;
    }
    if (
      ancestorOverlaps < minOverlaps ||
      distance < minDistance ||
      (distance === minDistance && cost < minCost)
    ) {
      minOverlaps = ancestorOverlaps;
      minDistance = distance;
      minCost = cost;
      best.point = candidatePoint;
      best.index = i;
    }
  }
  return best;
}

/** Packs one subgraph at its best candidate point. */
function placeGraph(state: CombineState, graph: Graph, compactCorners: boolean): void {
  state.guard.step();
  const corners = graphCorners(graph);
  const { graphTL, graphBR } = corners;
  if (compactCorners) trimCaptionCorners(graph, graphTL, graphBR);

  // Near candidates belong to this rigid component; the corner candidates stay open to every
  // later graph.
  let candidates: readonly Point[] = state.candidatePoints;
  let nearCenter: Point | undefined;
  if (state.hasNears && state.combined.nodes.length !== 0) {
    const near = componentNearCandidates(state.master, graph, state.combined, graphTL, state.guard);
    if (near !== undefined) {
      candidates = [...state.candidatePoints, ...near.candidates];
      nearCenter = near.center;
    }
  }
  const best = chooseCandidate(state, graph, candidates, corners, nearCenter);
  const points = state.candidatePoints;
  if (best.index >= 0 && best.index < points.length) {
    // Remove the candidate point used.
    points[best.index] = points[points.length - 1] as Point;
    points.pop();
  }

  // The graph goes to the chosen point, so every point relative to its top left moves by the
  // same offset.
  const offsetX = best.point.x - graphTL.x;
  const offsetY = best.point.y - graphTL.y;
  addToCombined(state, graph, offsetX, offsetY);

  // The graph's corners, now relative to the combined graph.
  graphTL.x += offsetX;
  graphTL.y += offsetY;
  graphBR.x += offsetX;
  graphBR.y += offsetY;
  state.combinedTL.x = Math.min(state.combinedTL.x, graphTL.x);
  state.combinedTL.y = Math.min(state.combinedTL.y, graphTL.y);
  state.combinedBR.x = Math.max(state.combinedBR.x, graphBR.x);
  state.combinedBR.y = Math.max(state.combinedBR.y, graphBR.y);
  pushCorners(state, graphTL, graphBR, graphTL.y, graphTL.x);
}

/** Go's `topologyIdentity`: the two graphs hold the same graph-owned maps. */
function sharesGraphOwnedTopology(a: Graph, b: Graph): boolean {
  return (
    a.containers === b.containers &&
    a.clusters === b.clusters &&
    a.trees === b.trees &&
    a.nodeToTree === b.nodeToTree &&
    a.hubs === b.hubs &&
    a.sequences === b.sequences &&
    a.directions === b.directions &&
    a.commonUncleSiblings === b.commonUncleSiblings
  );
}

/** The checks `CombineSubgraphs` makes before it collects anything. */
function checkInputs(
  masterGraph: Graph | undefined,
  graphs: readonly (Graph | undefined)[]
): Graph[] {
  if (masterGraph === undefined) throw new Error('TALA CombineSubgraphs requires a master graph');
  validate('CombineSubgraphs', masterGraph);
  if (graphs.length > MAX_ENGINE_NODES) {
    throw new Error(
      `TALA CombineSubgraphs subgraph count ${graphs.length} exceeds limit ${MAX_ENGINE_NODES}`
    );
  }
  // Graphs that share every graph-owned map share that topology, which then needs one full
  // preflight. Node-owned topology is checked for all of them below, as one union.
  const validated: Graph[] = [masterGraph];
  const allGraphs: Graph[] = [masterGraph];
  for (const graph of graphs) {
    if (graph === undefined) throw new Error('TALA CombineSubgraphs received a nil subgraph');
    if (!validated.some((seen) => sharesGraphOwnedTopology(seen, graph))) {
      validate('CombineSubgraphs', graph);
      validated.push(graph);
    }
    allGraphs.push(graph);
  }
  validateSubgraphCombination(allGraphs);
  return allGraphs;
}

/**
 * Go's `packing.CombineSubgraphs`: packs the laid-out subgraphs and returns a combined graph
 * that shares the master graph's topology. On a failure every node, point and edge is back as
 * it was.
 */
export function combineSubgraphs(
  ctx: RunContext,
  masterGraph: Graph | undefined,
  graphs: readonly (Graph | undefined)[],
  ancestorObstacles: readonly Box[]
): Graph {
  const allGraphs = checkInputs(masterGraph, graphs);
  const master = allGraphs[0] as Graph;
  let subgraphs = allGraphs.slice(1);
  const renderBudget = ctx.renderBudget ?? master.renderBudget;
  const guard = new WorkGuard('CombineSubgraphs', MAX_ENGINE_WORK_UNITS, renderBudget);
  const { allNodes, edgeSnapshots, hasNears } = collectGraphs(allGraphs, guard);
  const nodeSnapshots = snapshotCombineNodePositions(ctx, allNodes);
  const nodeGraphReferences = new Map<Node, Graph | undefined>();
  for (const snapshot of nodeSnapshots) nodeGraphReferences.set(snapshot.node, snapshot.node.graph);
  let complete = false;
  try {
    const combined = newGraph();
    if (renderBudget !== undefined) combined.renderBudget = renderBudget;
    copyEntitiesFrom(combined, master);
    if (subgraphs.length === 0) {
      complete = true;
      return combined;
    }
    const state: CombineState = {
      master,
      combined,
      guard,
      hasNears,
      ancestorObstacles,
      combinedTL: newPoint(Infinity, Infinity),
      combinedBR: newPoint(-Infinity, -Infinity),
      candidatePoints: [],
    };
    // The first subgraph (it holds every fixed node) always stays at 0,0.
    const firstGraph = subgraphs[0] as Graph;
    if (graphHasFixedNode(firstGraph)) {
      subgraphs = subgraphs.slice(1);
      placeFixedGraph(state, firstGraph);
    }
    const sortedByArea = [...subgraphs];
    sortSlice(sortedByArea, (a, b) => graphArea(a) > graphArea(b));
    const compactCorners = usesCompactCorners(state, subgraphs);
    for (const graph of sortedByArea) placeGraph(state, graph, compactCorners);
    complete = true;
    return combined;
  } finally {
    if (!complete) {
      restoreCombineNodePositions(nodeSnapshots);
      for (const [node, graph] of nodeGraphReferences) node.graph = graph;
      for (const [edge, snapshot] of edgeSnapshots) restoreCombineEdge(snapshot, edge);
    }
  }
}
