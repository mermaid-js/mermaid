// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/labeling/placement.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/labeling/placement.go (d2 411e9ce52): `Place`
// and `PlaceNewEdges` with what they reserve first (`nodeCaptionObstacle`, the arrowhead,
// fixed and loop labels, the boxes around shared segments) and `SharedSegmentClearance`.
// The node label and icon pass is in node-placement.ts, the edge label search in
// edge-search.ts and edge-placement.ts.
//
// Go's `Place` restores the label state it changed when it fails or panics; the port does
// the same for anything thrown.

import type { Point } from '../geo/point.ts';
import { PADDING } from '../label/position.ts';
import { isLoop } from '../layoutgraph/edge.ts';
import type { Edge } from '../layoutgraph/edge.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import type { Label } from '../layoutgraph/label.ts';
import { isImage } from '../layoutgraph/labeling-access.ts';
import { iconSize, labelTopLeft } from '../layoutgraph/node-fit.ts';
import type { Node } from '../layoutgraph/node.ts';
import { validatePositionedGraphSelection } from '../layoutgraph/positioned-validation.ts';
import { placeMovableEdgeLabels } from './edge-placement.ts';
import {
  captureLabelPlacement,
  guardedArrowheadLabel,
  guardedEdgeLabelTopLeft,
  LabelPlacementWorkGuard,
  MAX_LABEL_PLACEMENT_WORK,
  obstacleBox,
  restoreLabelPlacement,
} from './guard.ts';
import { placeNodeLabels } from './node-placement.ts';
import { findSharedSegmentsChecked, sharedSegmentBox } from './shared-segments.ts';

/** Go's `SharedSegmentClearance`: the room kept around a shared route segment. */
export const SHARED_SEGMENT_CLEARANCE = 2.5 * PADDING;

/** Go's `nodeCaptionObstacle`: the box of a node's label where it is now. */
export function nodeCaptionObstacle(graph: Graph, node: Node): Node {
  const label = node.label as Label;
  const topLeft = labelTopLeft(node, label.position, label.width, label.height);
  return obstacleBox(graph, topLeft, label.width, label.height, label.text);
}

/** The box of an edge's own label at its position, charged as Go charges it. */
function edgeLabelObstacle(graph: Graph, edge: Edge, guard: LabelPlacementWorkGuard): Node {
  const label = edge.label as Label;
  const topLeft = guardedEdgeLabelTopLeft(edge, label.position, label.width, label.height, guard);
  return obstacleBox(graph, topLeft as Point, label.width, label.height, label.text);
}

/** The boxes of an edge's arrowhead labels, source first. */
function arrowheadObstacles(
  graph: Graph,
  edge: Edge,
  guard: LabelPlacementWorkGuard,
  out: Node[]
): void {
  for (const [value, isTarget] of [
    [edge.sourceArrowheadLabel, false],
    [edge.targetArrowheadLabel, true],
  ] as const) {
    if (value === undefined) continue;
    const positioned = guardedArrowheadLabel(edge, isTarget, guard);
    if (positioned === undefined) continue;
    out.push(
      obstacleBox(graph, positioned.topLeft, positioned.width, positioned.height, value.text)
    );
  }
}

/** The box of a node's icon where it is now. */
export function iconObstacle(graph: Graph, node: Node): Node {
  const position = (node.icon as { position: number }).position;
  const size = iconSize(node, position);
  return obstacleBox(graph, labelTopLeft(node, position, size, size), size, size);
}

/**
 * The boxes around the shared stretches of route, `SHARED_SEGMENT_CLEARANCE` to each side, so
 * that a label does not sit where it could belong to several edges.
 */
function sharedSegmentObstacles(graph: Graph, guard: LabelPlacementWorkGuard): Node[] {
  const segments = findSharedSegmentsChecked(graph.edges, () => guard.step());
  return segments.map((segment, i) => {
    guard.step();
    const { topLeft, width, height } = sharedSegmentBox(segment, SHARED_SEGMENT_CLEARANCE);
    return obstacleBox(graph, topLeft, width, height, `fake_shared_segment_${i}`);
  });
}

/** The edges whose labels placement may move: labelled, not loops, not fixed. */
function movableEdges(edges: readonly Edge[], guard: LabelPlacementWorkGuard): Edge[] {
  return edges.filter((edge) => {
    guard.step();
    return edge.label !== undefined && !isLoop(edge) && !edge.label.positionFixed;
  });
}

/** Runs `body`, and puts the label state back if it throws. */
function atomically(graph: Graph, extraEdges: readonly Edge[], body: () => void): void {
  const snapshot = captureLabelPlacement(graph, extraEdges);
  try {
    body();
  } catch (error) {
    restoreLabelPlacement(snapshot);
    throw error;
  }
}

/** What `Place` reserves before it moves anything: fixed captions, arrowhead and fixed labels. */
function reserveForPlace(graph: Graph, guard: LabelPlacementWorkGuard): Node[] {
  const placed: Node[] = [];
  // Fixed captions first, so that a movable label sees them whatever the order of their owners.
  for (const node of graph.nodes) {
    guard.step();
    if (!node.isInvisible && node.label?.positionFixed === true) {
      placed.push(nodeCaptionObstacle(graph, node));
    }
  }
  for (const edge of graph.edges) {
    guard.step();
    arrowheadObstacles(graph, edge, guard, placed);
  }
  for (const edge of graph.edges) {
    guard.step();
    if (edge.label !== undefined && (isLoop(edge) || edge.label.positionFixed)) {
      placed.push(edgeLabelObstacle(graph, edge, guard));
    }
  }
  return placed;
}

/**
 * Go's `labeling.Place` (`place`): places every movable node label, icon and routed edge label
 * of `graph`. `workLimit` is for tests; a layout uses Go's limit. On a throw, the labels are as
 * they were.
 */
export function place(graph: Graph, workLimit: number = MAX_LABEL_PLACEMENT_WORK): void {
  const location = 'PlaceLabels';
  validatePositionedGraphSelection(location, graph);
  atomically(graph, [], () => {
    const guard = new LabelPlacementWorkGuard(location, workLimit, graph.renderBudget);
    const fixedCaptionCount = graph.nodes.filter(
      (node) => !node.isInvisible && node.label?.positionFixed === true
    ).length;
    const placed = reserveForPlace(graph, guard);
    placeNodeLabels(graph, placed, fixedCaptionCount, guard);
    const shared = sharedSegmentObstacles(graph, guard);
    placeMovableEdgeLabels(graph, movableEdges(graph.edges, guard), placed, shared, guard);
  });
}

/** The edge labels `PlaceNewEdges` keeps: those not asked for, the fixed ones, and loops'. */
function keptEdgeLabels(
  graph: Graph,
  newEdges: ReadonlySet<Edge>,
  guard: LabelPlacementWorkGuard,
  placed: Node[]
): void {
  for (const edge of graph.edges) {
    guard.step();
    arrowheadObstacles(graph, edge, guard, placed);
    const label = edge.label;
    if (label === undefined || isLoop(edge)) continue;
    if (newEdges.has(edge) && !label.positionFixed) continue;
    placed.push(edgeLabelObstacle(graph, edge, guard));
  }
  for (const edge of graph.edges) {
    guard.step();
    if (isLoop(edge) && edge.label !== undefined)
      placed.push(edgeLabelObstacle(graph, edge, guard));
  }
}

/** What `PlaceNewEdges` reserves: every label it keeps, and the nodes' icons and captions. */
function reserveForNewEdges(
  graph: Graph,
  newEdges: ReadonlySet<Edge>,
  guard: LabelPlacementWorkGuard
): Node[] {
  const placed: Node[] = [];
  keptEdgeLabels(graph, newEdges, guard, placed);
  for (const node of graph.nodes) {
    guard.step();
    if (node.icon !== undefined && !isImage(node)) placed.push(iconObstacle(graph, node));
    if (node.label !== undefined && !node.isInvisible) {
      placed.push(nodeCaptionObstacle(graph, node));
    }
  }
  return placed;
}

/**
 * Go's `labeling.PlaceNewEdges` (`placeNewEdges`): places the labels of `edges` only, with
 * every other label of `graph` kept where it is, as an obstacle.
 */
export function placeNewEdges(
  graph: Graph,
  edges: readonly Edge[],
  workLimit: number = MAX_LABEL_PLACEMENT_WORK
): void {
  const location = 'PlaceNewEdgeLabels';
  validatePositionedGraphSelection(location, graph, edges);
  atomically(graph, edges, () => {
    const guard = new LabelPlacementWorkGuard(location, workLimit, graph.renderBudget);
    const newEdges = new Set<Edge>();
    for (const edge of edges) {
      guard.step();
      newEdges.add(edge);
    }
    const placed = reserveForNewEdges(graph, newEdges, guard);
    const shared = sharedSegmentObstacles(graph, guard);
    placeMovableEdgeLabels(graph, movableEdges(edges, guard), placed, shared, guard);
  });
}
