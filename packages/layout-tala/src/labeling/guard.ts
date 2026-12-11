// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/labeling/guard.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/labeling/guard.go (d2 411e9ce52): the work
// guard of label placement, the snapshot that rolls a failed placement back, and the bounded
// counting kernels the search runs: overlaps, ancestry, cluster boxes, route lengths and the
// merge sorts.
//
// Go's guard also polls its context for cancellation every 64 units; the port has no
// cancellation (D776), so `check` is gone and only the work limit stops a run.

import { Orientation } from '../geo/orientation.ts';
import type { Point } from '../geo/point.ts';
import { euclideanDistance } from '../geo/route.ts';
import type { Segment } from '../geo/segment.ts';
import { isOutside } from '../label/geometry.ts';
import { PADDING } from '../label/position.ts';
import type { Position } from '../label/position.ts';
import { edgeLabelTopLeft } from '../layoutgraph/edge-labels.ts';
import type { Edge } from '../layoutgraph/edge.ts';
import type { Icon, Label } from '../layoutgraph/label.ts';
import {
  isImage,
  labelBoxesOverlap,
  labelOverlapArea,
  nodeCovers,
} from '../layoutgraph/labeling-access.ts';
import type { Cluster } from '../layoutgraph/cluster.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import {
  area,
  effectiveContainer,
  isContainerNode,
  orientation,
  overlapsLine,
} from '../layoutgraph/node-geometry.ts';
import { doesOverlapExact } from '../layoutgraph/node-overlap.ts';
import {
  labelledBoundingBoxValues,
  labelTopLeft,
  outsideIconReserve,
} from '../layoutgraph/node-fit.ts';
import { ancestryParent } from '../layoutgraph/graph-walk.ts';
import { newNode } from '../layoutgraph/node.ts';
import type { Node } from '../layoutgraph/node.ts';
import {
  MAX_ENGINE_TREE_DEPTH,
  MAX_LABEL_PLACEMENT_WORK_UNITS,
  WorkLimitError,
} from '../limits/work.ts';
import type { RenderWorkBudget } from '../limits/work.ts';
import { positionArrowheadLabel } from './arrowhead.ts';
import type { PositionedArrowheadLabel } from './arrowhead.ts';

/** Go's `maxLabelPlacementWorkUnits`. */
export const MAX_LABEL_PLACEMENT_WORK = MAX_LABEL_PLACEMENT_WORK_UNITS;
/** Go's `maxLabelPlacementAncestryDepth` (`layoutgraph.MaxTopologyDepth`). */
export const MAX_LABEL_PLACEMENT_ANCESTRY_DEPTH = MAX_ENGINE_TREE_DEPTH;

/**
 * Go's `labelPlacementWorkGuard`: every unit of quadratic or candidate work is counted and
 * bounded. `exhaustion` is what an optional search throws when its budget runs out, so the
 * caller can keep the placement it has; without it the guard throws a `WorkLimitError`.
 */
export class LabelPlacementWorkGuard {
  used = 0;
  limit: number;
  exhaustion: Error | undefined;
  readonly location: string;
  private readonly renderBudget: RenderWorkBudget | undefined;

  /** Go's `newLabelPlacementWorkGuard`. */
  constructor(location: string, limit: number, renderBudget?: RenderWorkBudget) {
    if (limit < 0) throw new RangeError(`TALA ${location} work limit must not be negative`);
    this.location = location;
    this.limit = limit;
    this.renderBudget = renderBudget;
  }

  /** A copy that counts on from the same units, Go's `repair := *guard`. */
  copy(): LabelPlacementWorkGuard {
    const guard = new LabelPlacementWorkGuard(this.location, this.limit, this.renderBudget);
    guard.used = this.used;
    guard.exhaustion = this.exhaustion;
    return guard;
  }

  step(): void {
    this.add(1);
  }

  add(units: number): void {
    if (units < 0) throw new RangeError(`TALA ${this.location} received a negative work estimate`);
    // Written so that the sum cannot pass the limit before the comparison.
    if (this.used < 0 || this.used > this.limit || units > this.limit - this.used) {
      throw this.exhaustion ?? new WorkLimitError(this.location, this.limit);
    }
    this.used += units;
    this.renderBudget?.charge(units);
  }
}

/** Go's `labelPlacementSnapshot`. */
export interface PlacementSnapshot {
  labels: { label: Label; position: Position }[];
  icons: { icon: Icon; position: Position }[];
  edgePercentages: { edge: Edge; percentage: number }[];
}

/**
 * Go's `captureLabelPlacement`: only the state placement owns, each label, icon and edge
 * once. The label and icon records themselves are kept, so aliases stay valid.
 */
export function captureLabelPlacement(
  graph: Graph | undefined,
  extraEdges: readonly Edge[] = []
): PlacementSnapshot {
  const snapshot: PlacementSnapshot = { labels: [], icons: [], edgePercentages: [] };
  const seenLabels = new Set<Label>();
  const seenIcons = new Set<Icon>();
  const seenEdges = new Set<Edge>();
  const captureLabel = (label: Label | undefined): void => {
    if (label === undefined || seenLabels.has(label)) return;
    seenLabels.add(label);
    snapshot.labels.push({ label, position: label.position });
  };
  const captureEdge = (edge: Edge | undefined): void => {
    if (edge === undefined) return;
    captureLabel(edge.label);
    if (seenEdges.has(edge)) return;
    seenEdges.add(edge);
    snapshot.edgePercentages.push({ edge, percentage: edge.labelPercentage });
  };
  for (const node of graph?.nodes ?? []) {
    captureLabel(node.label);
    const icon = node.icon;
    if (icon !== undefined && !seenIcons.has(icon)) {
      seenIcons.add(icon);
      snapshot.icons.push({ icon, position: icon.position });
    }
  }
  for (const edge of graph?.edges ?? []) captureEdge(edge);
  for (const edge of extraEdges) captureEdge(edge);
  return snapshot;
}

/** Go's `(labelPlacementSnapshot).restore`. */
export function restoreLabelPlacement(snapshot: PlacementSnapshot): void {
  for (const state of snapshot.labels) state.label.position = state.position;
  for (const state of snapshot.icons) state.icon.position = state.position;
  for (const state of snapshot.edgePercentages) state.edge.labelPercentage = state.percentage;
}

/** A square box of the graph that stands for a label, an icon or a shared segment. */
export function obstacleBox(
  graph: Graph,
  topLeft: Point,
  width: number,
  height: number,
  d2Id?: string
): Node {
  const box = newNode(0, width, height);
  box.topLeft = topLeft;
  box.d2Id = d2Id;
  box.graph = graph;
  return box;
}

/** Go's `nodeOverlapCount`. */
export function nodeOverlapCount(
  node: Node,
  nodes: readonly Node[],
  delta: number,
  guard: LabelPlacementWorkGuard
): number {
  let count = 0;
  for (const other of nodes) {
    guard.step();
    if (labelBoxesOverlap(node, other, delta)) count++;
  }
  return count;
}

/** Go's `partialNodeOverlapCount`: overlaps that `other` does not cover. */
export function partialNodeOverlapCount(
  node: Node,
  nodes: readonly Node[],
  delta: number,
  guard: LabelPlacementWorkGuard
): number {
  let count = 0;
  for (const other of nodes) {
    guard.step();
    if (labelBoxesOverlap(node, other, delta) && !nodeCovers(other, node)) count++;
  }
  return count;
}

/** Go's `nodeOverlapStats`. */
export interface NodeOverlapStats {
  area: number;
  count: number;
  exact: number;
}

/**
 * Go's `edgeLabelObstacleOverlaps`: each obstacle counted once, with the last one the box
 * overlaps exactly, for pair placement when there is just one.
 */
export function edgeLabelObstacleOverlaps(
  box: Node,
  obstacles: readonly Node[],
  guard: LabelPlacementWorkGuard
): { overlaps: NodeOverlapStats; blocker: Node | undefined } {
  const overlaps: NodeOverlapStats = { area: 0, count: 0, exact: 0 };
  let blocker: Node | undefined;
  for (const obstacle of obstacles) {
    guard.step();
    if (labelBoxesOverlap(box, obstacle, PADDING)) {
      overlaps.count++;
      if (doesOverlapExact(box, obstacle)) {
        overlaps.exact++;
        blocker = obstacle;
      }
    }
  }
  return { overlaps, blocker };
}

/** Go's `nodeOverlapArea`. */
export function nodeOverlapArea(
  node: Node,
  nodes: readonly Node[],
  delta: number,
  partial: boolean,
  guard: LabelPlacementWorkGuard
): NodeOverlapStats {
  const overlaps: NodeOverlapStats = { area: 0, count: 0, exact: 0 };
  for (const other of nodes) {
    guard.step();
    if (!labelBoxesOverlap(node, other, delta) || (partial && nodeCovers(other, node))) continue;
    if (delta === 0 || doesOverlapExact(node, other)) {
      overlaps.exact++;
      overlaps.area += labelOverlapArea(node, other);
      overlaps.count++;
    }
    if (!isContainerNode(other)) {
      overlaps.area += area(node);
      overlaps.count++;
    }
  }
  return overlaps;
}

/** Go's `edgeOverlapCount`: the route segments of `edges` the box meets within `delta`. */
export function edgeOverlapCount(
  node: Node,
  edges: readonly Edge[],
  delta: number,
  guard: LabelPlacementWorkGuard
): number {
  let count = 0;
  for (const edge of edges) {
    guard.step();
    for (let i = 1; i < edge.points.length; i++) {
      guard.step();
      if (overlapsLine(node, edge.points[i - 1] as Point, edge.points[i] as Point, delta)) count++;
    }
  }
  return count;
}

/** Go's `collectLabelPlacementAncestors`: the node and its effective containers, outwards. */
export function collectLabelPlacementAncestors(node: Node, guard: LabelPlacementWorkGuard): Node[] {
  const ancestors: Node[] = [];
  let depth = 0;
  for (let current: Node | undefined = node; current !== undefined; depth++) {
    if (depth >= MAX_LABEL_PLACEMENT_ANCESTRY_DEPTH) {
      throw new Error(
        `TALA ${guard.location} container depth exceeds limit ${MAX_LABEL_PLACEMENT_ANCESTRY_DEPTH}`
      );
    }
    guard.step();
    ancestors.push(current);
    current = effectiveContainer(current);
  }
  return ancestors;
}

/** Go's `isLabelPlacementDescendantOf`, bounded by the ancestry depth. */
export function isLabelPlacementDescendantOf(
  maybeDescendant: Node | undefined,
  maybeAncestor: Node | undefined,
  guard: LabelPlacementWorkGuard
): boolean {
  let current = maybeDescendant;
  for (let depth = 0; ; depth++) {
    if (maybeAncestor === current) return true;
    if (current === undefined) return false;
    if (depth >= MAX_LABEL_PLACEMENT_ANCESTRY_DEPTH) {
      throw new Error(
        `TALA ${guard.location} ancestry depth exceeds limit ${MAX_LABEL_PLACEMENT_ANCESTRY_DEPTH}`
      );
    }
    guard.step();
    current = ancestryParent(current);
  }
}

/** For each side, whether `other` reaches past `node` there. */
const REACHES_PAST: Partial<
  Record<Orientation, (node: Node, tl: Point, other: Node, o: Point) => boolean>
> = {
  [Orientation.Left]: (_n, tl, _o, o) => o.x < tl.x,
  [Orientation.Top]: (_n, tl, _o, o) => o.y < tl.y,
  [Orientation.Right]: (n, tl, other, o) => o.x + other.width > tl.x + n.width,
  [Orientation.Bottom]: (n, tl, other, o) => o.y + other.height > tl.y + n.height,
};

function nodeReachesPastSide(
  node: Node,
  tl: Point,
  other: Node,
  reachesPast: ((node: Node, tl: Point, other: Node, o: Point) => boolean) | undefined
): boolean {
  const o = other.topLeft;
  if (other === node || o === undefined || reachesPast === undefined) return false;
  return reachesPast(node, tl, other, o);
}

/** Go's `clusterBoundaryNodePlacement`: no other node reaches past `node` on that side. */
function clusterBoundaryNodePlacement(
  node: Node,
  nodes: readonly Node[],
  side: Orientation,
  guard: LabelPlacementWorkGuard
): boolean {
  const tl = node.topLeft as Point;
  const reachesPast = REACHES_PAST[side];
  for (const other of nodes) {
    guard.step();
    if (nodeReachesPastSide(node, tl, other, reachesPast)) return false;
  }
  return true;
}

/** The outside padding of a cluster member's label on one side. */
function sidePadding(
  node: Node,
  nodes: readonly Node[],
  side: Orientation,
  guard: LabelPlacementWorkGuard
): number {
  return clusterBoundaryNodePlacement(node, nodes, side, guard) ? PADDING : 2 * PADDING;
}

function growMinForLabel(
  node: Node,
  nodes: readonly Node[],
  bounds: { tl: Point; br: Point },
  labelTL: Point,
  guard: LabelPlacementWorkGuard
): void {
  if (labelTL.x < bounds.tl.x) {
    bounds.tl.x = Math.floor(labelTL.x - sidePadding(node, nodes, Orientation.Left, guard));
  }
  if (labelTL.y < bounds.tl.y) {
    bounds.tl.y = Math.floor(labelTL.y - sidePadding(node, nodes, Orientation.Top, guard));
  }
}

function growMaxForLabel(
  node: Node,
  nodes: readonly Node[],
  bounds: { tl: Point; br: Point },
  labelTL: Point,
  guard: LabelPlacementWorkGuard
): void {
  const label = node.label as Label;
  const right = labelTL.x + label.width;
  const bottom = labelTL.y + label.height;
  if (right > bounds.br.x) {
    bounds.br.x = Math.ceil(right + sidePadding(node, nodes, Orientation.Right, guard));
  }
  if (bottom > bounds.br.y) {
    bounds.br.y = Math.ceil(bottom + sidePadding(node, nodes, Orientation.Bottom, guard));
  }
}

function growForLabel(
  node: Node,
  nodes: readonly Node[],
  bounds: { tl: Point; br: Point },
  guard: LabelPlacementWorkGuard
): void {
  const label = node.label as Label;
  const labelTL = labelTopLeft(node, label.position, label.width, label.height);
  growMinForLabel(node, nodes, bounds, labelTL, guard);
  growMaxForLabel(node, nodes, bounds, labelTL, guard);
}

/** Go's `clusterNodeBoundingBoxPlacement`: a cluster member's box with its outside parts. */
export function clusterNodeBoundingBoxPlacement(
  node: Node | undefined,
  nodes: readonly Node[],
  guard: LabelPlacementWorkGuard
): { tl: Point; br: Point } {
  if (node?.topLeft === undefined) {
    throw new Error(`TALA ${guard.location} cluster contains an unplaced node`);
  }
  guard.step();
  // Go's box, 3D or multiple faces and loop offsets, without the peer set: node-fit's.
  const bounds = labelledBoundingBoxValues(node, undefined, true);
  const { tl, br } = bounds;
  if (node.label !== undefined && isOutside(node.label.position)) {
    growForLabel(node, nodes, bounds, guard);
  }
  const icon = node.icon;
  if (icon !== undefined && !isImage(node) && isOutside(icon.position)) {
    const size = outsideIconReserve(node);
    const iconTL = labelTopLeft(node, icon.position, size, size);
    const outside = 2 * PADDING;
    tl.x = Math.min(tl.x, Math.floor(iconTL.x - outside));
    tl.y = Math.min(tl.y, Math.floor(iconTL.y - outside));
    br.x = Math.max(br.x, Math.ceil(iconTL.x + size + outside));
    br.y = Math.max(br.y, Math.ceil(iconTL.y + size + outside));
  }
  return bounds;
}

/**
 * Go's `clusterLabelPlacementOrientation`: where `node` lies from the cluster's box, and the
 * index of `member` among the cluster's nodes (-1 when it is not one).
 */
export function clusterLabelPlacementOrientation(
  node: Node,
  member: Node,
  cluster: Cluster,
  guard: LabelPlacementWorkGuard
): { orientation: Orientation; index: number } {
  let tl = { x: -Infinity, y: -Infinity };
  let br = { x: Infinity, y: Infinity };
  if (cluster.nodes.length > 0) {
    tl = { x: Infinity, y: Infinity };
    br = { x: -Infinity, y: -Infinity };
    for (const clusterNode of cluster.nodes) {
      const box = clusterNodeBoundingBoxPlacement(clusterNode, cluster.nodes, guard);
      tl.x = Math.min(tl.x, box.tl.x);
      tl.y = Math.min(tl.y, box.tl.y);
      br.x = Math.max(br.x, box.br.x);
      br.y = Math.max(br.y, box.br.y);
    }
  }
  const shell = newNode(0, br.x - tl.x, br.y - tl.y);
  shell.topLeft = tl;
  const facing = orientation(node, shell);
  let index = -1;
  for (let i = 0; i < cluster.nodes.length; i++) {
    guard.step();
    if (cluster.nodes[i] === member) {
      index = i;
      break;
    }
  }
  return { orientation: facing, index };
}

/** Go's `routeLengthPlacement`: the route's length, a unit of work per segment. */
export function routeLengthPlacement(edge: Edge, guard: LabelPlacementWorkGuard): number {
  let length = 0;
  for (let i = 1; i < edge.points.length; i++) {
    guard.step();
    const a = edge.points[i - 1] as Point;
    const b = edge.points[i] as Point;
    length += euclideanDistance(a.x, a.y, b.x, b.y);
  }
  return length;
}

/**
 * Go's `edgeLabelTopLeft`: d2's route label helper walks the route twice, once for its length
 * and once to the distance, so both walks are charged first.
 */
export function guardedEdgeLabelTopLeft(
  edge: Edge,
  position: Position,
  width: number,
  height: number,
  guard: LabelPlacementWorkGuard
): Point | undefined {
  for (let pass = 0; pass < 2; pass++) guard.add(edge.points.length);
  return edgeLabelTopLeft(edge, position, width, height);
}

/** Go's `positionedArrowheadLabel`: its own length walk and the helper's two are charged. */
export function guardedArrowheadLabel(
  edge: Edge,
  isTarget: boolean,
  guard: LabelPlacementWorkGuard
): PositionedArrowheadLabel | undefined {
  for (let pass = 0; pass < 3; pass++) guard.add(edge.points.length);
  return positionArrowheadLabel(edge, isTarget, edge.points);
}

/** One merge of the sort: the runs `[start, middle)` and `[middle, end)` of `source` into `buffer`. */
function mergeRuns<T>(
  source: readonly T[],
  buffer: T[],
  bounds: { start: number; middle: number; end: number },
  less: (left: T, right: T) => boolean,
  step: (() => void) | undefined
): void {
  const { start, middle, end } = bounds;
  let left = start;
  let right = middle;
  let output = start;
  while (left < middle && right < end) {
    step?.();
    // The left item on a tie, as `sort.SliceStable` keeps it.
    if (less(source[right] as T, source[left] as T)) buffer[output++] = source[right++] as T;
    else buffer[output++] = source[left++] as T;
  }
  while (left < middle) {
    step?.();
    buffer[output++] = source[left++] as T;
  }
  while (right < end) {
    step?.();
    buffer[output++] = source[right++] as T;
  }
}

/**
 * Go's bottom-up merge sort of `sortLabelPlacementEdges` and `sortSharedSegmentGroup`: stable,
 * a unit of work for each item moved.
 */
export function guardedMergeSort<T>(
  items: T[],
  less: (left: T, right: T) => boolean,
  step: (() => void) | undefined
): T[] {
  let source = items;
  // Sized, with holes: each merge pass writes every slot before the next pass reads it.
  let buffer: T[] = [];
  buffer.length = items.length;
  for (let width = 1; width < source.length; ) {
    for (let start = 0; start < source.length; start += 2 * width) {
      const middle = Math.min(start + width, source.length);
      const end = Math.min(start + 2 * width, source.length);
      mergeRuns(source, buffer, { start, middle, end }, less, step);
    }
    [source, buffer] = [buffer, source];
    if (width > Math.trunc(source.length / 2)) break;
    width *= 2;
  }
  return source;
}

/**
 * Go's `sortLabelPlacementEdges`: routes of more than two points first, then shorter routes
 * first.
 */
export function sortLabelPlacementEdges(
  edges: readonly Edge[],
  guard: LabelPlacementWorkGuard
): Edge[] {
  const items = edges.map((edge) => {
    guard.step();
    return { edge, length: routeLengthPlacement(edge, guard) };
  });
  type Item = (typeof items)[number];
  const less = (left: Item, right: Item): boolean => {
    if (right.edge.points.length === 2 && left.edge.points.length > 2) return true;
    if (left.edge.points.length === 2 && right.edge.points.length > 2) return false;
    return left.length < right.length;
  };
  return guardedMergeSort(items, less, () => guard.step()).map((item) => item.edge);
}

/** Go's `sortSharedSegmentGroup`: in place, by start, then by end. */
export function sortSharedSegmentGroup(
  segments: Segment[],
  coordinate: (point: Point) => number,
  step: (() => void) | undefined
): void {
  if (segments.length < 2) return;
  const less = (left: Segment, right: Segment): boolean => {
    if (coordinate(left.start) === coordinate(right.start)) {
      return coordinate(left.end) < coordinate(right.end);
    }
    return coordinate(left.start) < coordinate(right.start);
  };
  const sorted = guardedMergeSort(segments, less, step);
  if (sorted !== segments) segments.splice(0, segments.length, ...sorted);
}
