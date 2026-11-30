// Mermaid's own code, under the MIT License: see the NOTICE file.

// The Mermaid adapter's out pass: one walk that writes the `LayoutModel` from the graph of the
// seed that won. Not from TALA (D2's `patch.go` writes D2 records).
//
// A group's title, an edge's label and its end labels are where TALA placed them: the box of
// `labelTopLeft`, `edgeLabelTopLeft` and `arrowheadLabelTopLeft`, given as its centre. Since
// the live path runs TALA's pipeline (#1479) every label has a position; the simple rules
// below stand in only for a label TALA left without one.

import type {
  LayoutGraph,
  LayoutModel,
  LayoutModelEdge,
  Point as ModelPoint,
  RoutePoint,
  Side,
} from '@mermaid-js/core/layout';
import type { Box } from '../geo/box.ts';
import type { Point } from '../geo/point.ts';
import { pointAtDistance, routeLength } from '../geo/route.ts';
import { PADDING, UNSET } from '../label/position.ts';
import { arrowheadLabelTopLeft, edgeLabelTopLeft } from '../layoutgraph/edge-labels.ts';
import type { Edge } from '../layoutgraph/edge.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import type { Label } from '../layoutgraph/label.ts';
import { labelTopLeft } from '../layoutgraph/node-fit.ts';
import type { Node } from '../layoutgraph/node.ts';
import { isContainerNode } from '../layoutgraph/node-geometry.ts';
import { endsOnBoxes } from './box-ends.ts';
import { clearEndLabels } from './end-labels.ts';
import type { EndBox } from './box-ends.ts';
import type { TalaInput } from './in.ts';

/** The smallest box around everything the model holds. */
interface Extent {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

function grow(extent: Extent, x: number, y: number, width = 0, height = 0): void {
  extent.minX = Math.min(extent.minX, x - width / 2);
  extent.minY = Math.min(extent.minY, y - height / 2);
  extent.maxX = Math.max(extent.maxX, x + width / 2);
  extent.maxY = Math.max(extent.maxY, y + height / 2);
}

const placed = (node: Node): Point => {
  if (node.topLeft === undefined) throw new Error(`TALA left node ${node.id} without a position`);
  return node.topLeft;
};

/** The side of `box` that `point` lies on, or is nearest to. */
function sideOf(box: Box, point: Point): Side {
  const at = box.topLeft as Point;
  const distances: [Side, number][] = [
    ['top', Math.abs(point.y - at.y)],
    ['bottom', Math.abs(point.y - (at.y + box.height))],
    ['left', Math.abs(point.x - at.x)],
    ['right', Math.abs(point.x - (at.x + box.width))],
  ];
  let best = distances[0] as [Side, number];
  for (const candidate of distances) if (candidate[1] < best[1]) best = candidate;
  return best[0];
}

/** Whether the segment from `a` to `b` runs more across than down. TALA's run one way only. */
const runsAcross = (a: Point, b: Point): boolean => Math.abs(b.x - a.x) > Math.abs(b.y - a.y);

/**
 * The route's points, each with the axis of the segment that reaches it. The first point takes
 * the axis of the segment that leaves it.
 */
function routePoints(points: readonly Point[]): RoutePoint[] {
  const out: RoutePoint[] = [];
  for (const [index, point] of points.entries()) {
    const from = points[Math.max(index - 1, 0)] as Point;
    const to = points[Math.max(index, 1)] as Point;
    out.push({ x: point.x, y: point.y, axis: runsAcross(from, to) ? 'h' : 'v' });
  }
  return out;
}

/** The centre of a box of `label`'s size at `topLeft`. */
const centreOf = (topLeft: Point, label: Label): ModelPoint => ({
  x: topLeft.x + label.width / 2,
  y: topLeft.y + label.height / 2,
});

/** The edge label's centre: TALA's box, or a point along the route when it has no position. */
function edgeLabelPoint(edge: Edge, label: Label, points: readonly Point[]): ModelPoint {
  const topLeft =
    label.position === UNSET
      ? undefined
      : edgeLabelTopLeft(edge, label.position, label.width, label.height);
  if (topLeft !== undefined) return centreOf(topLeft, label);
  const along = edge.reversedForLayout ? 1 - edge.labelPercentage : edge.labelPercentage;
  return pointAtDistance(points, along * routeLength(points)).point;
}

/** The box an edge end is put back on: a node's, not a group's (D785). */
function endBox(node: Node): EndBox | undefined {
  if (isContainerNode(node)) return undefined;
  const at = placed(node);
  return { x: at.x, y: at.y, width: node.width, height: node.height };
}

function modelEdge(edge: Edge, extent: Extent): LayoutModelEdge {
  if (edge.points.length < 2) throw new Error(`TALA left edge ${edge.id} without a route`);
  // An edge that was turned round for the layout is given back in the author's direction.
  const [source, target] = edge.reversedForLayout ? [edge.to, edge.from] : [edge.from, edge.to];
  const points = endsOnBoxes(
    edge.reversedForLayout ? [...edge.points].reverse() : edge.points,
    endBox(source),
    endBox(target)
  );
  const [startLabel, endLabel] = edge.reversedForLayout
    ? [edge.targetArrowheadLabel, edge.sourceArrowheadLabel]
    : [edge.sourceArrowheadLabel, edge.targetArrowheadLabel];
  const out: LayoutModelEdge = {
    points: routePoints(points),
    ports: {
      source: sideOf(source, points[0] as Point),
      target: sideOf(target, points.at(-1) as Point),
    },
  };
  for (const p of points) grow(extent, p.x, p.y);
  if (edge.label !== undefined) {
    out.label = edgeLabelPoint(edge, edge.label, points);
    grow(extent, out.label.x, out.label.y, edge.label.width, edge.label.height);
  }
  // TALA's arrowhead label sits at an end of the route as TALA has it; which end the author
  // calls the start depends on whether the edge was turned round.
  const arrowheadPoint = (label: Label, atTarget: boolean): ModelPoint =>
    centreOf(arrowheadLabelTopLeft(edge, edge.points, atTarget, label), label);
  // The end labels grow the extent once they are clear of each other (`toModel`).
  if (startLabel !== undefined) out.startLabel = arrowheadPoint(startLabel, edge.reversedForLayout);
  if (endLabel !== undefined) out.endLabel = arrowheadPoint(endLabel, !edge.reversedForLayout);
  return out;
}

function shift(model: LayoutModel, dx: number, dy: number): void {
  const move = (p: ModelPoint | undefined): void => {
    if (p === undefined) return;
    p.x += dx;
    p.y += dy;
  };
  for (const node of model.nodes.values()) move(node);
  for (const group of model.groups.values()) {
    move(group);
    move(group.title);
  }
  for (const edge of model.edges.values()) {
    for (const p of edge.points) move(p);
    move(edge.label);
    move(edge.startLabel);
    move(edge.endLabel);
  }
}

/** The title's centre: TALA's label box, or under the top border for a group without a label. */
function groupTitlePoint(node: Node, at: Point, titleHeight: number): ModelPoint {
  const label = node.label;
  if (label !== undefined && label.position !== UNSET) {
    return centreOf(labelTopLeft(node, label.position, label.width, label.height), label);
  }
  return { x: at.x + node.width / 2, y: at.y + PADDING + titleHeight / 2 };
}

/**
 * Writes the nodes and the groups in the order the `LayoutGraph` has them: TALA's stages
 * reorder its node list. A box is TALA's, whole numbers and all. TALA grows a node whose sides
 * are too short for its ports (several edges to one peer, a self-loop), and the routes end on
 * the box it grew; the model reports that box, as `LayoutModelNode` allows (D140), and the
 * renderer brings each end in to the outline it draws.
 */
function writeNodes(result: Graph, source: LayoutGraph, model: LayoutModel, extent: Extent): void {
  // Dense ids are small numbers. Anything else is a node the engine made for itself.
  const byIndex = new Map<number, Node>();
  for (const node of result.nodes) if (typeof node.id === 'number') byIndex.set(node.id - 1, node);
  const box = (node: Node): { at: Point; x: number; y: number } => {
    const at = placed(node);
    const x = at.x + node.width / 2;
    const y = at.y + node.height / 2;
    grow(extent, x, y, node.width, node.height);
    return { at, x, y };
  };
  for (const [index, leaf] of source.nodes.entries()) {
    const node = byIndex.get(index);
    if (node === undefined) continue;
    const { x, y } = box(node);
    model.nodes.set(leaf.id, { x, y, width: node.width, height: node.height });
  }
  for (const [index, group] of source.groups.entries()) {
    const node = byIndex.get(source.nodes.length + index);
    if (node === undefined) continue;
    const { at, x, y } = box(node);
    const title = groupTitlePoint(node, at, group.title?.height ?? 0);
    model.groups.set(group.id, { x, y, width: node.width, height: node.height, title });
  }
}

/** Grows `extent` by each end label, where `clearEndLabels` left it. */
function growByEndLabels(model: LayoutModel, source: LayoutGraph, extent: Extent): void {
  for (const edge of source.edges) {
    const route = model.edges.get(edge.id);
    const [start, end] = [edge.startLabel, edge.endLabel];
    if (route?.startLabel && start) {
      grow(extent, route.startLabel.x, route.startLabel.y, start.width, start.height);
    }
    if (route?.endLabel && end) {
      grow(extent, route.endLabel.x, route.endLabel.y, end.width, end.height);
    }
  }
}

/**
 * The out pass: the `LayoutModel` of `result`, the graph of the seed that won, in the frame
 * `LayoutModel` uses (the drawing starts at 0, 0, with `diagramPadding` around it).
 */
export function toModel(input: TalaInput, result: Graph): LayoutModel {
  const { source } = input;
  const model: LayoutModel = {
    width: 0,
    height: 0,
    nodes: new Map(),
    edges: new Map(),
    groups: new Map(),
    direction: source.direction,
  };
  const extent: Extent = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
  writeNodes(result, source, model, extent);
  for (const edge of result.edges) {
    const from = source.edges[typeof edge.id === 'number' ? edge.id - 1 : -1];
    if (from !== undefined) model.edges.set(from.id, modelEdge(edge, extent));
  }
  clearEndLabels(model, source);
  growByEndLabels(model, source, extent);
  if (extent.minX === Infinity) return model;
  const padding = source.diagramPadding ?? 0;
  shift(model, padding - extent.minX, padding - extent.minY);
  model.width = extent.maxX - extent.minX + 2 * padding;
  model.height = extent.maxY - extent.minY + 2 * padding;
  return model;
}
