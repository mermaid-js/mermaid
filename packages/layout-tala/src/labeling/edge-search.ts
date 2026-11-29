// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/labeling/placement.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/labeling/placement.go (d2 411e9ce52):
// `findBestEdgeLabelPosition`, the search for one edge label's place (split into its
// candidate order, its node partition and its scoring), `labelPercentageSearchRange`,
// `ScoreEdgeLabelOverlaps`, `scoreNodeLabelOverlaps` and `isClusterPathSharedChecked`.

import { Orientation } from '../geo/orientation.ts';
import type { Point } from '../geo/point.ts';
import {
  isOnEdge,
  mirrored,
  UNLOCKED_BOTTOM,
  UNLOCKED_MIDDLE,
  UNLOCKED_TOP,
} from '../label/edge-positions.ts';
import { isUnlocked, PADDING } from '../label/position.ts';
import type { Position } from '../label/position.ts';
import { isClusterEdge } from '../layoutgraph/edge-labels.ts';
import type { Edge } from '../layoutgraph/edge.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import type { Label } from '../layoutgraph/label.ts';
import { adjacent, area } from '../layoutgraph/node-geometry.ts';
import type { Node } from '../layoutgraph/node.ts';
import type { Cluster } from '../layoutgraph/cluster.ts';
import type { EdgeLabelAlternatives, EdgeLabelPlacement } from './edge-placement.ts';
import {
  clusterLabelPlacementOrientation,
  edgeLabelObstacleOverlaps,
  edgeOverlapCount,
  guardedEdgeLabelTopLeft,
  isLabelPlacementDescendantOf,
  nodeOverlapArea,
  nodeOverlapCount,
  obstacleBox,
  routeLengthPlacement,
} from './guard.ts';
import type { LabelPlacementWorkGuard } from './guard.ts';
import { EDGE_LABEL_PREFERENCE_ORDER } from './model.ts';
import type { SearchRange } from './model.ts';

/** Go's `placementSearchInterval`: the step of the percentage search along a route. */
const PLACEMENT_SEARCH_INTERVAL = 0.025;

/** What `ScoreEdgeLabelOverlaps` weighs, Go's seven parameters. */
export interface EdgeLabelOverlaps {
  labelArea: number;
  nodeOverlapArea: number;
  nodeOverlapCount: number;
  edgeOverlapCount: number;
  almostLabelOverlapCount: number;
  labelOverlapCount: number;
  sharedSegmentOverlapCount: number;
}

/** Go's `ScoreEdgeLabelOverlaps`: the painted area placement and seed selection both weigh. */
export function scoreEdgeLabelOverlaps(o: EdgeLabelOverlaps): number {
  let score = 0;
  if (o.labelArea > 0) score = (o.nodeOverlapArea / o.labelArea) * 2;
  // Avoid other labels as much as possible.
  score += o.labelOverlapCount * 10;
  score += o.almostLabelOverlapCount;
  // Crossing other edges is worse than sitting on a shared segment.
  score += o.nodeOverlapCount * 2;
  score += o.edgeOverlapCount * 2;
  score += o.sharedSegmentOverlapCount;
  return score;
}

/** Go's `scoreNodeLabelOverlaps`: a label-label overlap costs twice a node or edge overlap. */
export function scoreNodeLabelOverlaps(
  nodeOverlaps: number,
  edgeOverlaps: number,
  labelOverlaps: number
): number {
  return nodeOverlaps + edgeOverlaps + 2 * labelOverlaps;
}

/** The two ends of the segment that a cluster edge may share: the far end's last, or the first. */
function clusterSegment(edge: Edge, fromCluster: boolean): [Point, Point] {
  const n = edge.points.length;
  return fromCluster
    ? [edge.points[n - 1] as Point, edge.points[n - 2] as Point]
    : [edge.points[0] as Point, edge.points[1] as Point];
}

/** The closed intervals of two collinear axis-aligned segments overlap. */
function segmentsShare(p1: Point, p2: Point, op1: Point, op2: Point): boolean {
  if (p1.x === p2.x && op1.x === op2.x && p1.x === op1.x) {
    return (
      Math.max(p1.y, p2.y) >= Math.min(op1.y, op2.y) &&
      Math.max(op1.y, op2.y) >= Math.min(p1.y, p2.y)
    );
  }
  if (p1.y === p2.y && op1.y === op2.y && p1.y === op1.y) {
    return (
      Math.max(p1.x, p2.x) >= Math.min(op1.x, op2.x) &&
      Math.max(op1.x, op2.x) >= Math.min(p1.x, p2.x)
    );
  }
  return false;
}

/**
 * Go's `isClusterPathSharedChecked`: the cluster edge shares its path with another edge of the
 * cluster to the same node. `step` charges a unit of work.
 */
export function isClusterPathSharedChecked(edge: Edge, step: (() => void) | undefined): boolean {
  step?.();
  let clusterNodes: readonly Node[];
  let adjacentNode: Node;
  let fromCluster = false;
  if (edge.from.cluster !== undefined) {
    clusterNodes = edge.from.cluster.nodes;
    adjacentNode = edge.to;
    fromCluster = true;
  } else if (edge.to.cluster !== undefined) {
    clusterNodes = edge.to.cluster.nodes;
    adjacentNode = edge.from;
  } else {
    return false;
  }
  // From a cluster only the last segment can be shared; to a cluster only the first.
  const [p1, p2] = clusterSegment(edge, fromCluster);
  for (const n of clusterNodes) {
    step?.();
    for (const other of n.edges) {
      step?.();
      // Only edges to the same connected node.
      if (other === edge || adjacent(n, other) !== adjacentNode) continue;
      const [op1, op2] = clusterSegment(other, fromCluster);
      if (segmentsShare(p1, p2, op1, op2)) return true;
    }
  }
  return false;
}

/**
 * Go's `labelPercentageSearchRange`: for an edge from or to a cluster node, only the segment
 * at the cluster end is searched, short of half the label.
 */
export function labelPercentageSearchRange(edge: Edge, length: number): SearchRange {
  const label = edge.label as Label;
  const halfHeight = label.height / 2;
  const halfWidth = label.width / 2;
  const n = edge.points.length;
  if (edge.from.cluster !== undefined) {
    const p1 = edge.points[0] as Point;
    const p2 = edge.points[1] as Point;
    if (p1.x === p2.x && Math.abs(p1.y - p2.y) > halfHeight) {
      return { start: 0, end: Math.min(1, (Math.abs(p1.y - p2.y) - halfHeight) / length) };
    } else if (Math.abs(p1.x - p2.x) > halfWidth) {
      return { start: 0, end: Math.min(1, (Math.abs(p1.x - p2.x) - halfWidth) / length) };
    }
  } else if (edge.to.cluster !== undefined) {
    const p1 = edge.points[n - 1] as Point;
    const p2 = edge.points[n - 2] as Point;
    if (p1.x === p2.x && Math.abs(p1.y - p2.y) > halfHeight) {
      return { start: Math.max(0, (length - Math.abs(p1.y - p2.y) + halfHeight) / length), end: 1 };
    } else if (Math.abs(p1.x - p2.x) > halfWidth) {
      return { start: Math.max(0, (length - Math.abs(p1.x - p2.x) + halfWidth) / length), end: 1 };
    }
  }
  return { start: 0, end: 1 };
}

/**
 * The unlocked position that keeps a shared cluster path's labels symmetric: towards the top
 * for members before the middle on one side, the bottom on the other, none for the middle.
 */
function symmetricPosition(
  facing: Orientation,
  index: number,
  cluster: Cluster,
  flip: boolean
): Position[] {
  const middle = (cluster.nodes.length - 1) / 2;
  let topFirst: boolean;
  if (facing === Orientation.Right || facing === Orientation.Top) topFirst = !flip;
  else if (facing === Orientation.Left || facing === Orientation.Bottom) topFirst = flip;
  else return [];
  if (index < middle) return [topFirst ? UNLOCKED_TOP : UNLOCKED_BOTTOM];
  if (index > middle) return [topFirst ? UNLOCKED_BOTTOM : UNLOCKED_TOP];
  return [];
}

/** The positions `findBestEdgeLabelPosition` tries, in order. */
function candidatePositions(edge: Edge, guard: LabelPlacementWorkGuard): Position[] {
  const label = edge.label as Label;
  const after: Position[] = [UNLOCKED_TOP, UNLOCKED_BOTTOM, UNLOCKED_MIDDLE];
  if (isUnlocked(label.position)) {
    // Prefer the unlocked positions before the others.
    const first =
      label.position === UNLOCKED_MIDDLE
        ? [UNLOCKED_MIDDLE, UNLOCKED_TOP, UNLOCKED_BOTTOM]
        : [label.position, mirrored(label.position), UNLOCKED_MIDDLE];
    return [...first, ...EDGE_LABEL_PREFERENCE_ORDER];
  }
  if (!isClusterEdge(edge)) return [...EDGE_LABEL_PREFERENCE_ORDER, ...after];
  if (!isClusterPathSharedChecked(edge, () => guard.step())) {
    return [...EDGE_LABEL_PREFERENCE_ORDER, ...after];
  }
  // Symmetric placements for the labels of a cluster's shared path.
  const fromCluster = edge.from.cluster;
  const symmetric =
    fromCluster !== undefined
      ? (() => {
          const { orientation, index } = clusterLabelPlacementOrientation(
            edge.to,
            edge.from,
            fromCluster,
            guard
          );
          return symmetricPosition(orientation, index, fromCluster, false);
        })()
      : (() => {
          const toCluster = edge.to.cluster as Cluster;
          const { orientation, index } = clusterLabelPlacementOrientation(
            edge.from,
            edge.to,
            toCluster,
            guard
          );
          return symmetricPosition(orientation, index, toCluster, true);
        })();
  return [...symmetric, UNLOCKED_MIDDLE, ...EDGE_LABEL_PREFERENCE_ORDER];
}

/** The graph's nodes that contain an end of the edge, and the rest. */
function partitionAncestors(
  edge: Edge,
  graph: Graph,
  guard: LabelPlacementWorkGuard
): { ancestors: Node[]; nonAncestors: Node[] } {
  const ancestors: Node[] = [];
  const nonAncestors: Node[] = [];
  for (const n of graph.nodes) {
    guard.step();
    const fromDescendant = isLabelPlacementDescendantOf(edge.from, n, guard);
    const toDescendant = isLabelPlacementDescendantOf(edge.to, n, guard);
    if (n !== edge.from && n !== edge.to && (fromDescendant || toDescendant)) ancestors.push(n);
    else nonAncestors.push(n);
  }
  return { ancestors, nonAncestors };
}

/** What one search reads: the edge, its graph and the boxes placed so far. */
interface Search {
  readonly edge: Edge;
  readonly graph: Graph;
  readonly placed: readonly Node[];
  readonly shared: readonly Node[];
  readonly otherEdges: readonly Edge[];
  readonly ancestors: readonly Node[];
  readonly nonAncestors: readonly Node[];
  readonly alternatives: EdgeLabelAlternatives | undefined;
  readonly guard: LabelPlacementWorkGuard;
  best: EdgeLabelPlacement;
}

/** The edges a candidate is checked against: the other cluster edges count twice. */
function scoredEdges(s: Search, position: Position): Edge[] {
  const { edge, guard } = s;
  let edges: Edge[] = isOnEdge(position) ? [...s.otherEdges] : [...s.graph.edges];
  const cluster = edge.from.cluster ?? edge.to.cluster;
  if (cluster === undefined) return edges;
  const byFrom = edge.from.cluster !== undefined;
  edges = [...edges];
  for (const other of s.otherEdges) {
    guard.step();
    if ((byFrom ? other.from.cluster : other.to.cluster) === cluster) edges.push(other);
  }
  return edges;
}

/** Go's `checkPosition` closure: scores one candidate and keeps it if it is the best yet. */
function checkPosition(s: Search, position: Position): void {
  const { edge, guard } = s;
  const label = edge.label as Label;
  guard.step();
  const topLeft = guardedEdgeLabelTopLeft(edge, position, label.width, label.height, guard);
  const box = obstacleBox(s.graph, topLeft as Point, label.width, label.height, label.text);
  const edges = scoredEdges(s, position);
  // An ancestor counts only when the label overlaps it partly.
  const ancestorOverlaps = nodeOverlapArea(box, s.ancestors, PADDING, true, guard);
  const nodeOverlaps = nodeOverlapArea(box, s.nonAncestors, PADDING, false, guard);
  const edgePaddingOverlaps = edgeOverlapCount(box, edges, PADDING, guard);
  const edgeExactOverlaps = edgeOverlapCount(box, edges, 0, guard);
  const { overlaps, blocker } = edgeLabelObstacleOverlaps(box, s.placed, guard);
  const sharedSegmentOverlapCount = nodeOverlapCount(box, s.shared, PADDING, guard);
  const score = scoreEdgeLabelOverlaps({
    labelArea: area(box),
    nodeOverlapArea: ancestorOverlaps.area + nodeOverlaps.area,
    nodeOverlapCount: ancestorOverlaps.count + nodeOverlaps.count,
    edgeOverlapCount: edgePaddingOverlaps + Math.ceil(edgeExactOverlaps * 0.5),
    almostLabelOverlapCount: overlaps.count + Math.ceil(overlaps.exact * 0.5),
    labelOverlapCount: overlaps.exact,
    sharedSegmentOverlapCount,
  });
  const conflicts = ancestorOverlaps.exact + nodeOverlaps.exact + overlaps.exact;
  const candidate: EdgeLabelPlacement = {
    position,
    percentage: edge.labelPercentage,
    box,
    score,
    conflicts,
    blocker: undefined,
  };
  // Shape and text overlaps hide content; the other penalties choose between clear places.
  if (conflicts < s.best.conflicts || (conflicts === s.best.conflicts && score < s.best.score)) {
    s.best = candidate;
  }
  const alternatives = s.alternatives;
  if (
    alternatives !== undefined &&
    ancestorOverlaps.exact + nodeOverlaps.exact === 0 &&
    overlaps.exact === alternatives.conflicts
  ) {
    candidate.blocker = blocker;
    alternatives.choices.push(candidate);
  }
}

const done = (s: Search): boolean =>
  s.alternatives === undefined && s.best.score === 0 && s.best.conflicts === 0;

/** Tries an unlocked position along the route, or at the edge's own percentage when set. */
function searchUnlocked(s: Search, position: Position, routeLength: () => number): void {
  const { edge, guard } = s;
  if (edge.labelPercentage !== 0) {
    // A percentage set during layout is kept.
    checkPosition(s, position);
    return;
  }
  const range = labelPercentageSearchRange(edge, routeLength());
  for (let i = range.start; i < range.end; i += PLACEMENT_SEARCH_INTERVAL) {
    guard.step();
    edge.labelPercentage = i;
    checkPosition(s, position);
    if (done(s)) break;
  }
  edge.labelPercentage = 0;
}

/**
 * Go's `findBestEdgeLabelPosition`: the best place for the edge's label among the boxes
 * placed so far, fewest exact overlaps first, then the lowest score. With `alternatives`, it
 * also collects every place blocked only by that many labels, for the repair search.
 */
export function findBestEdgeLabelPosition(
  edge: Edge,
  graph: Graph,
  placed: readonly Node[],
  shared: readonly Node[],
  alternatives: EdgeLabelAlternatives | undefined,
  guard: LabelPlacementWorkGuard
): EdgeLabelPlacement {
  // The edge itself does not count as an overlap; outside labels are preferred already.
  const otherEdges: Edge[] = [];
  for (const other of graph.edges) {
    guard.step();
    if (other !== edge) otherEdges.push(other);
  }
  const positions = candidatePositions(edge, guard);
  const { ancestors, nonAncestors } = partitionAncestors(edge, graph, guard);
  const s: Search = {
    edge,
    graph,
    placed,
    shared,
    otherEdges,
    ancestors,
    nonAncestors,
    alternatives,
    guard,
    best: {
      position: 0,
      percentage: 0,
      box: undefined,
      score: Infinity,
      conflicts: Number.MAX_SAFE_INTEGER,
      blocker: undefined,
    },
  };
  let length: number | undefined;
  const routeLength = (): number => (length ??= routeLengthPlacement(edge, guard));
  // By how many nodes, edges and placed labels each place overlaps.
  for (const position of positions) {
    guard.step();
    if (done(s)) break;
    if (isUnlocked(position)) searchUnlocked(s, position, routeLength);
    else checkPosition(s, position);
  }
  return s.best;
}
