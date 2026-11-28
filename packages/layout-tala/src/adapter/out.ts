// The Mermaid adapter's out pass: one walk that writes the `LayoutModel` from the graph of the
// seed that won. Not from TALA (D2's `patch.go` writes D2 records).
//
// Provisional, until #1478 ports TALA's label geometry (`label.GetPointOnBox`,
// `label.GetPointOnRoute`, `labelgeom`): the points of a group's title, an edge's label and its
// end labels are worked out here with simple rules. #1480 replaces them with TALA's.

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
import { PADDING } from '../label/position.ts';
import type { Edge } from '../layoutgraph/edge.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import type { Label } from '../layoutgraph/label.ts';
import type { Node } from '../layoutgraph/node.ts';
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

/** Provisional: an end label sits on the route, clear of the end's node by its own size. */
function endLabelPoint(points: readonly Point[], label: Label, fromEnd: boolean): ModelPoint {
  const reach = Math.sqrt(label.width * label.width + label.height * label.height) / 2 + PADDING;
  const length = routeLength(points);
  const distance = Math.min(reach, length / 2);
  return pointAtDistance(points, fromEnd ? length - distance : distance).point;
}

function modelEdge(edge: Edge, extent: Extent): LayoutModelEdge {
  if (edge.points.length < 2) throw new Error(`TALA left edge ${edge.id} without a route`);
  // An edge that was turned round for the layout is given back in the author's direction.
  const points = edge.reversedForLayout ? [...edge.points].reverse() : edge.points;
  const [source, target] = edge.reversedForLayout ? [edge.to, edge.from] : [edge.from, edge.to];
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
    // Provisional: the label's centre is `labelPercentage` of the way along the route.
    const along = edge.reversedForLayout ? 1 - edge.labelPercentage : edge.labelPercentage;
    out.label = pointAtDistance(points, along * routeLength(points)).point;
    grow(extent, out.label.x, out.label.y, edge.label.width, edge.label.height);
  }
  if (startLabel !== undefined) {
    out.startLabel = endLabelPoint(points, startLabel, false);
    grow(extent, out.startLabel.x, out.startLabel.y, startLabel.width, startLabel.height);
  }
  if (endLabel !== undefined) {
    out.endLabel = endLabelPoint(points, endLabel, true);
    grow(extent, out.endLabel.x, out.endLabel.y, endLabel.width, endLabel.height);
  }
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

function writeNodes(result: Graph, source: LayoutGraph, model: LayoutModel, extent: Extent): void {
  const nodeCount = source.nodes.length;
  for (const node of result.nodes) {
    // Dense ids are small numbers. Anything else is a node the engine made for itself.
    const index = typeof node.id === 'number' ? node.id - 1 : -1;
    const at = placed(node);
    const x = at.x + node.width / 2;
    const y = at.y + node.height / 2;
    const leaf = source.nodes[index];
    const group = source.groups[index - nodeCount];
    if (index >= 0 && leaf !== undefined) {
      // The node keeps its measured size, centred in the whole-number box TALA placed.
      model.nodes.set(leaf.id, { x, y, width: leaf.width, height: leaf.height });
    } else if (group !== undefined) {
      // Provisional: the title is centred under the top border.
      const drop = PADDING + (group.title?.height ?? 0) / 2;
      const title = { x, y: at.y + drop };
      model.groups.set(group.id, { x, y, width: node.width, height: node.height, title });
    } else {
      continue;
    }
    grow(extent, x, y, node.width, node.height);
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
  if (extent.minX === Infinity) return model;
  const padding = source.diagramPadding ?? 0;
  shift(model, padding - extent.minX, padding - extent.minY);
  model.width = extent.maxX - extent.minX + 2 * padding;
  model.height = extent.maxY - extent.minY + 2 * padding;
  return model;
}
