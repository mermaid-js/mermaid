// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/routing/standalone_route_guard.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/routing/standalone_route_guard.go
// (d2 411e9ce52): the guarded helpers route search calls (`portEdgesGuarded`,
// `edgeHasDuplicateInGuarded`, `filterEdgeAncestorsGuarded`,
// `sourceAndTargetClusterNodesGuarded`, `overlappingEdgesGuarded`,
// `edgeCanOverlapEdgesGuarded` and `positionedArrowheadLabelCostGuarded`). `reserveSort` of
// the stage guard is `RouteWorkGuard.reserveSort` (route-stage-guard.ts). The post-processing
// helpers of the same Go file (`tryStraightEdgeFallbackGuarded`, `reorderDuplicatesInEdges…`,
// `traceToShapeBorderGuarded` and what they call) come with #1477, in this file.

import { boxesOverlap } from '../geo/box.ts';
import type { Point } from '../geo/point.ts';
import { PADDING } from '../label/position.ts';
import type { PositionedArrowheadLabel } from '../labeling/arrowhead.ts';
import { isDirected } from '../layoutgraph/edge-arrows.ts';
import type { Edge } from '../layoutgraph/edge.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { graphTurnCost } from '../layoutgraph/graph-costs.ts';
import { labelBoxesOverlap } from '../layoutgraph/labeling-access.ts';
import { newNode } from '../layoutgraph/node.ts';
import type { Node } from '../layoutgraph/node.ts';
import { isDescendantOf, overlapsLine } from '../layoutgraph/node-geometry.ts';
import { isDuplicateOf, sourcePort, targetPort } from '../layoutgraph/routing-access.ts';
import {
  directedEdgesCanOverlap,
  edgeCanOverlapEdges,
  isVerticalOrHorizontalOverlap,
} from './coordinator-edge-overlap.ts';
import { PointMap } from './ovg.ts';
import type { OVGNode } from './ovg-node.ts';
import type { Route } from './route.ts';
import type { WorkBudget } from './work.ts';

/** Go's `map[geo.Point][]*Edge` of `portEdgesGuarded`, with its ports in first-seen order. */
export interface PortEdges {
  readonly byPort: PointMap<Edge[]>;
  readonly ports: Point[];
}

/**
 * Go's `portEdgesGuarded`: the edges at each port of `node`, by the port's point. Go's map has
 * no order; `ports` holds the ports as first seen, and no caller depends on the order.
 */
export function portEdgesGuarded(edges: readonly Edge[], node: Node, guard: WorkBudget): PortEdges {
  const portEdges: PortEdges = { byPort: new PointMap(), ports: [] };
  for (const edge of edges) {
    guard.step();
    let port: Point | undefined;
    if (edge.from === node) port = sourcePort(edge);
    else if (edge.to === node) port = targetPort(edge);
    else continue;
    if (port === undefined) continue;
    const list = portEdges.byPort.get(port);
    if (list === undefined) {
      portEdges.byPort.set(port, [edge]);
      portEdges.ports.push(port);
    } else list.push(edge);
  }
  return portEdges;
}

/** Go's `edgeHasDuplicateInGuarded`. */
export function edgeHasDuplicateInGuarded(
  edge: Edge,
  edges: readonly Edge[],
  guard: WorkBudget
): boolean {
  for (const otherEdge of edges) {
    guard.step();
    if (isDuplicateOf(otherEdge, edge)) return true;
  }
  return false;
}

/** Go's `filterEdgeAncestorsGuarded`: the nodes other than the containers of the edge's ends. */
export function filterEdgeAncestorsGuarded(
  edge: Edge,
  nodes: readonly Node[],
  guard: WorkBudget
): Node[] {
  const nonAncestors: Node[] = [];
  for (const node of nodes) {
    guard.step();
    const ancestor =
      node !== edge.from &&
      node !== edge.to &&
      (isDescendantOf(edge.from, node) || isDescendantOf(edge.to, node));
    if (!ancestor) nonAncestors.push(node);
  }
  return nonAncestors;
}

function addClusterNodes(
  nodes: readonly Node[],
  except: Node,
  into: Map<Node, boolean>,
  guard: WorkBudget
): void {
  for (const clusterNode of nodes) {
    guard.step();
    if (clusterNode !== except) into.set(clusterNode, true);
  }
}

/**
 * Go's `sourceAndTargetClusterNodesGuarded`: the other members of the clusters of `source`
 * and of `target`. Go's `map[*Node]bool` is a `Map` whose values are `true`.
 */
export function sourceAndTargetClusterNodesGuarded(
  g: Graph,
  source: Node,
  target: Node,
  guard: WorkBudget
): { sourceClusterNodes: Map<Node, boolean>; targetClusterNodes: Map<Node, boolean> } {
  const sourceClusterNodes = new Map<Node, boolean>();
  const targetClusterNodes = new Map<Node, boolean>();
  for (const cluster of g.clusters.values()) {
    guard.step();
    let isSource = false;
    let isTarget = false;
    for (const clusterNode of cluster.nodes) {
      guard.step();
      if (clusterNode === source) isSource = true;
      if (clusterNode === target) isTarget = true;
    }
    if (isSource) addClusterNodes(cluster.nodes, source, sourceClusterNodes, guard);
    if (isTarget) addClusterNodes(cluster.nodes, target, targetClusterNodes, guard);
  }
  return { sourceClusterNodes, targetClusterNodes };
}

/** Go's `overlappingEdgesGuarded`: the edges with a segment on the line of `start`-`end`. */
export function overlappingEdgesGuarded(
  start: Point,
  end: Point,
  otherEdges: readonly Edge[],
  guard: WorkBudget
): Edge[] {
  const overlapping: Edge[] = [];
  for (const edge of otherEdges) {
    guard.step();
    for (let i = 0; i < edge.points.length - 1; i++) {
      guard.step();
      if (
        isVerticalOrHorizontalOverlap(
          start,
          end,
          edge.points[i] as Point,
          edge.points[i + 1] as Point
        )
      ) {
        overlapping.push(edge);
        break;
      }
    }
  }
  return overlapping;
}

/**
 * Go's `edgeCanOverlapEdgesGuarded`: `edgeCanOverlapEdges`, with its passes charged first. Go's
 * one-poll shortcut for an empty list only saves context polls: the result and the units are
 * those of the general path.
 */
export function edgeCanOverlapEdgesGuarded(
  edge: Edge,
  otherEdges: readonly Edge[],
  sourceClusterNodes: ReadonlyMap<Node, boolean> | undefined,
  targetClusterNodes: ReadonlyMap<Node, boolean> | undefined,
  guard: WorkBudget
): boolean {
  if (otherEdges.length > 0 && isDirected(edge)) {
    guard.add(otherEdges.length);
    return directedEdgesCanOverlap(edge, otherEdges);
  }
  // edgeCanOverlapEdges makes at most ten passes over the list.
  for (let pass = 0; pass < 10; pass++) guard.add(otherEdges.length);
  return edgeCanOverlapEdges(edge, otherEdges, sourceClusterNodes, targetClusterNodes);
}

/** A node of the label's box in the edge's graph, as Go's `fakeLabelNode`. */
function labelNode(positioned: PositionedArrowheadLabel): Node {
  const node = newNode(0, positioned.width, positioned.height);
  node.topLeft = positioned.topLeft;
  node.graph = positioned.edge.from.graph;
  return node;
}

function overlapsLabel(
  positioned: PositionedArrowheadLabel,
  labels: readonly PositionedArrowheadLabel[],
  guard: WorkBudget
): boolean {
  for (const other of labels) {
    guard.step();
    if (positioned.edge === other.edge && positioned.isTarget === other.isTarget) continue;
    if (boxesOverlap(positioned, other) && positioned.text !== other.text) return true;
  }
  return false;
}

function crossesLine(fake: Node, points: readonly Point[], guard: WorkBudget): boolean {
  for (let i = 1; i < points.length; i++) {
    guard.step();
    if (overlapsLine(fake, points[i - 1] as Point, points[i] as Point, 0)) return true;
  }
  return false;
}

/** How many of `lines` (other than the label's own edge's) cross the label, a step each. */
function crossedLines(
  fake: Node,
  own: Edge,
  lines: readonly { edge: Edge; points: () => readonly Point[] }[],
  guard: WorkBudget
): number {
  let count = 0;
  for (const line of lines) {
    guard.step();
    if (line.edge !== own && crossesLine(fake, line.points(), guard)) count++;
  }
  return count;
}

/**
 * Go's `positionedArrowheadLabelCostGuarded`: infinite when the label overlaps another label
 * with other text; else four turns for each node it overlaps and one turn for each route
 * (or edge) it crosses.
 */
export function positionedArrowheadLabelCostGuarded(
  positioned: PositionedArrowheadLabel,
  nodes: readonly Node[],
  labels: readonly PositionedArrowheadLabel[],
  routes: readonly Route[] | undefined,
  edges: readonly Edge[] | undefined,
  guard: WorkBudget
): number {
  if (overlapsLabel(positioned, labels, guard)) return Infinity;
  const graph = positioned.edge.from.graph as Graph;
  const fake = labelNode(positioned);
  let overlapCount = 0;
  for (const node of nodes) {
    guard.step();
    if (labelBoxesOverlap(fake, node, PADDING)) overlapCount++;
  }
  let penalty = 4 * graphTurnCost(graph) * overlapCount;
  const routeLines = (routes ?? []).map((route) => ({
    edge: route.gEdge,
    points: () => route.ovgNodes.map((n: OVGNode) => n.point),
  }));
  const edgeLines = (edges ?? []).map((edge) => ({ edge, points: () => edge.points }));
  const overlappingEdgeCount =
    crossedLines(fake, positioned.edge, routeLines, guard) +
    crossedLines(fake, positioned.edge, edgeLines, guard);
  penalty += graphTurnCost(graph) * overlappingEdgeCount;
  return penalty;
}
