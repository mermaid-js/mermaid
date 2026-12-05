// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/loops/loops.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/loops/loops.go (d2 411e9ce52): what
// `ComputeOffsets` and `UpdateOffsets` reach: `separateCorners`, `computeOffsets`, `loopPorts`,
// `routeLoops`, `reserveFrozenCorners`, `tableRowRoutes`, `tableRowLaneWidth`,
// `IsTableRowLoop`, `tableRowRoute`, `edgesInOrder`, `findLoopPortsForEdge`, `makeLoopPorts`,
// `closestPorts`, `routeLoop`, `makeBendPoint`, `makeIntersectionPoint` and
// `computeEdgeOffset`; and, for edge routing (#1476), `Route`, `RouteSelected` and
// `EnableSeparateCorners`.

import { round } from '../go-math/index.ts';
import { isVertical } from '../geo/orientation-methods.ts';
import { Orientation } from '../geo/orientation.ts';
import type { Point } from '../geo/point.ts';
import { euclideanDistance } from '../geo/route.ts';
import { GoPanic } from '../go-runtime/panic.ts';
import { OUTSIDE_TOP_CENTER } from '../label/edge-positions.ts';
import { hasSourceArrow, hasTableColumn, hasTargetArrow } from '../layoutgraph/edge-arrows.ts';
import { edgeBoundingBoxValues } from '../layoutgraph/edge-labels.ts';
import type { Arrowhead } from '../layoutgraph/edge-style.ts';
import { isLoop } from '../layoutgraph/edge.ts';
import type { Edge } from '../layoutgraph/edge.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { center } from '../layoutgraph/node-geometry.ts';
import { labelledBoundingBoxValues } from '../layoutgraph/node-fit.ts';
import { nodePorts } from '../layoutgraph/node-ports.ts';
import type { Node } from '../layoutgraph/node.ts';
import { portIndices } from '../nodeshape/ports.ts';
import { tableColumnPortValue } from '../nodeshape/table.ts';
import { compareNumbers } from '../go-sort/index.ts';
import { sortFunc, sortStableFunc } from '../xsort/index.ts';
import { loopsNonNilEquals } from './geometry.ts';

const SHARED_PORT_LOOP_GAP = 30.0;

/**
 * Go's `loops.EnableSeparateCorners`: marks the loop hosts of this trial's graph, so that
 * placement and routing use the same alternative corner assignment.
 */
export function enableSeparateCorners(g: Graph): void {
  for (const edge of g.edges) {
    if (isLoop(edge)) edge.from.separateLoopCorners = true;
  }
}

/** Go's `loops.Route`: routes every self-edge of `n` and returns them. */
export function route(n: Node): Edge[] {
  return routeLoops(n, undefined);
}

/** Go's `loops.RouteSelected`: plans the chosen loops together; the others keep their routes. */
export function routeSelected(n: Node, selected: ReadonlySet<Edge>): Edge[] {
  return routeLoops(n, selected);
}

/**
 * Go's `separateCorners`: equivalent loops (two or more, all with the same arrowheads) may
 * take the four corners in turn.
 */
function separateCorners(edges: readonly Edge[]): boolean {
  let first: Edge | undefined;
  let count = 0;
  for (const e of edges) {
    if (!isLoop(e)) continue;
    first ??= e;
    count++;
    if (
      first.sourceArrowhead !== e.sourceArrowhead ||
      first.targetArrowhead !== e.targetArrowhead
    ) {
      return false;
    }
  }
  return count >= 2;
}

/** Go's `loops.ComputeOffsets`: refreshes the loop extents of every node of `graph`. */
export function computeOffsets(graph: Graph): void {
  for (const node of graph.nodes) updateOffsets(node);
}

/** Go's `loops.UpdateOffsets`: refreshes the room kept around `node` for its self-edges. */
export function updateOffsets(node: Node): void {
  if (!node.edges.some(isLoop)) {
    // The last loop may have been removed or reconnected.
    node.loopOffsets = undefined;
    return;
  }
  // The ports, which routing needs, need a position.
  const tlIsNil = node.topLeft === undefined;
  if (tlIsNil) node.topLeft = { x: 0, y: 0 };
  computeNodeOffsets(node);
  if (tlIsNil) node.topLeft = undefined;
}

/** Go's unexported `computeOffsets`: the loops' share of the node's bounds. */
function computeNodeOffsets(node: Node): void {
  const offsets = new Map<Orientation, number>();
  node.loopOffsets = offsets;

  const { tl, br } = labelledBoundingBoxValues(node, undefined, true);
  const loop = labelledBoundingBoxValues(node, undefined, true);
  const loopTL = loop.tl;
  const loopBR = loop.br;
  for (const edge of routeLoops(node, undefined)) {
    if (!isLoop(edge)) continue;
    const e = edgeBoundingBoxValues(edge);
    loopTL.x = Math.min(loopTL.x, e.tl.x);
    loopTL.y = Math.min(loopTL.y, e.tl.y);
    loopBR.x = Math.max(loopBR.x, e.br.x);
    loopBR.y = Math.max(loopBR.y, e.br.y);
    // Routes made at a stand-in position would stay there while the node moves.
    edge.points = [];
  }

  if (loopsNonNilEquals(tl, loopTL) && loopsNonNilEquals(br, loopBR)) return;

  offsets.set(Orientation.Left, round(Math.abs(tl.x - loopTL.x)));
  offsets.set(Orientation.Right, round(Math.abs(br.x - loopBR.x)));
  offsets.set(Orientation.Top, round(Math.abs(tl.y - loopTL.y)));
  offsets.set(Orientation.Bottom, round(Math.abs(br.y - loopBR.y)));
  const at = (o: Orientation): number => offsets.get(o) ?? 0;
  offsets.set(Orientation.TopLeft, Math.max(at(Orientation.Top), at(Orientation.Left)));
  offsets.set(Orientation.TopRight, Math.max(at(Orientation.Top), at(Orientation.Right)));
  offsets.set(Orientation.BottomLeft, Math.max(at(Orientation.Bottom), at(Orientation.Left)));
  offsets.set(Orientation.BottomRight, Math.max(at(Orientation.Bottom), at(Orientation.Right)));
}

/** Go's `loopPorts`: one corner's port pair while loops are routed. */
interface LoopPorts {
  verticalOffset: number;
  horizontalOffset: number;
  hasSourceArrowhead: boolean | undefined;
  hasTargetArrowhead: boolean | undefined;
  sourceArrowhead: Arrowhead;
  targetArrowhead: Arrowhead;
  from: Point;
  fromDirection: Orientation;
  to: Point;
  toDirection: Orientation;
}

/** Go's `newLoopPorts`. */
function newLoopPorts(
  from: Point,
  to: Point,
  fromDirection: Orientation,
  toDirection: Orientation
): LoopPorts {
  return {
    verticalOffset: 0,
    horizontalOffset: 0,
    hasSourceArrowhead: undefined,
    hasTargetArrowhead: undefined,
    sourceArrowhead: '',
    targetArrowhead: '',
    from,
    fromDirection,
    to,
    toDirection,
  };
}

const SPLIT_ORDER = [0, 3, 1, 2] as const;

/**
 * Go's `routeLoops`: routes the node's loops by rule, one corner each, by arrowheads and label
 * size. With `selected`, only those loops move and the others keep their routes.
 */
export function routeLoops(n: Node, selected: ReadonlySet<Edge> | undefined): Edge[] {
  const split = n.separateLoopCorners && separateCorners(n.edges);
  const routedEdges: Edge[] = [];
  const ordered = edgesInOrder(n.edges);
  let rowRoutes: Map<Edge, Point[]> | undefined;
  if (n.shape.numColumns > 0) rowRoutes = tableRowRoutes(ordered, selected);
  const corners: CornerRouting = { n, ordered, selected, split, availablePorts: undefined };
  let loopIndex = 0;
  for (const e of ordered) {
    if (!isLoop(e)) continue;
    if (selected !== undefined && !selected.has(e)) continue;
    routedEdges.push(e);
    if (e.label !== undefined) e.label.position = OUTSIDE_TOP_CENTER;
    loopIndex++;
    if (isTableRowLoop(e)) {
      e.points = rowRoutes?.get(e) ?? [];
      continue;
    }
    routeCornerLoop(corners, e, loopIndex);
  }
  return routedEdges;
}

/** What `routeLoops` keeps across its loops for the corner routes (Go's locals). */
interface CornerRouting {
  n: Node;
  ordered: readonly Edge[];
  selected: ReadonlySet<Edge> | undefined;
  split: boolean;
  availablePorts: LoopPorts[] | undefined;
}

/** Part of Go's `routeLoops`: routes one loop on a corner and records it on the corner's ports. */
function routeCornerLoop(corners: CornerRouting, e: Edge, loopIndex: number): void {
  if (corners.availablePorts === undefined) {
    corners.availablePorts = makeLoopPorts(corners.n);
    if (corners.selected !== undefined) {
      reserveFrozenCorners(corners.availablePorts, corners.ordered, corners.selected);
    }
  }
  const availablePorts = corners.availablePorts;
  let portsPair = findLoopPortsForEdge(e, availablePorts);
  if (corners.split) {
    // Start on opposite corners to separate both incoming and outgoing ports.
    portsPair = availablePorts[SPLIT_ORDER[(loopIndex - 1) % SPLIT_ORDER.length] as number];
  }
  if (portsPair === undefined) {
    throw new GoPanic('TALA found no loop ports for a self-edge');
  }
  e.points = routeLoop(portsPair);
  const offset = computeEdgeOffset(e);
  portsPair.verticalOffset = offset.vertical;
  portsPair.horizontalOffset = offset.horizontal;
  portsPair.hasSourceArrowhead = hasSourceArrow(e);
  portsPair.hasTargetArrowhead = hasTargetArrow(e);
  portsPair.sourceArrowhead = e.sourceArrowhead;
  portsPair.targetArrowhead = e.targetArrowhead;
}

/** Go's `reserveFrozenCorners`: the room that kept loops take at each corner. */
function reserveFrozenCorners(
  ports: LoopPorts[],
  edges: readonly Edge[],
  selected: ReadonlySet<Edge>
): void {
  for (const edge of edges) {
    if (selected.has(edge) || !isLoop(edge) || edge.points.length < 2) continue;
    const { tl, br } = edgeBoundingBoxValues(edge);
    for (const p of ports) reserveCorner(p, tl, br);
  }
}

/** Part of Go's `reserveFrozenCorners`: one corner's room for one kept loop's bounds. */
function reserveCorner(p: LoopPorts, tl: Point, br: Point): void {
  let hPort = p.from;
  let vPort = p.to;
  let hDir = p.fromDirection;
  let vDir = p.toDirection;
  if (isVertical(hDir)) {
    [hPort, vPort] = [vPort, hPort];
    [hDir, vDir] = [vDir, hDir];
  }
  let h = hPort.x - tl.x;
  let v = vPort.y - tl.y;
  if (hDir === Orientation.Right) h = br.x - hPort.x;
  if (vDir === Orientation.Bottom) v = br.y - vPort.y;
  if (h > 0 && v > 0) {
    p.horizontalOffset = Math.max(p.horizontalOffset, h);
    p.verticalOffset = Math.max(p.verticalOffset, v);
  }
}

/** Go's `band` of `tableRowRoutes`. */
interface Band {
  near: number;
  far: number;
}

/** The depth of a kept route's run outside the node, for `frozenBands`. */
function runDepth(n: Node, p: Point, q: Point): number {
  const topLeft = n.topLeft;
  if (topLeft === undefined) throw new GoPanic('TALA table loop host has no position');
  if (p.x === q.x) return Math.max(topLeft.x - p.x, p.x - topLeft.x - n.width);
  if (p.y === q.y) return Math.max(topLeft.y - p.y, p.y - topLeft.y - n.height);
  return 0;
}

function keptLoopBand(e: Edge): Band | undefined {
  // A kept path may come from another router: reserve the depths of its outside runs.
  const n = e.from;
  let near = Infinity;
  let far = -Infinity;
  for (let i = 1; i < e.points.length; i++) {
    const depth = runDepth(n, e.points[i - 1] as Point, e.points[i] as Point);
    if (depth > 0) {
      near = Math.min(near, depth);
      far = Math.max(far, depth);
    }
  }
  return near <= far ? { near, far: far + tableRowLaneWidth(e) } : undefined;
}

function appendFrozenBand(occupied: Band[], e: Edge): void {
  const band = keptLoopBand(e);
  if (band !== undefined) occupied.push(band);
}

/** The first half of Go's `tableRowRoutes`: the bands kept routes take, by nearest first. */
function frozenBands(ordered: readonly Edge[], selected: ReadonlySet<Edge>): Band[] {
  const occupied: Band[] = [];
  for (const e of ordered) {
    if (!selected.has(e) && isLoop(e)) appendFrozenBand(occupied, e);
  }
  sortFunc(occupied, (a, b) => compareNumbers(a.near, b.near));
  return occupied;
}

/** Go's `tableRowRoutes`: the lanes of a table's row loops, outside its left side. */
function tableRowRoutes(
  ordered: readonly Edge[],
  selected: ReadonlySet<Edge> | undefined
): Map<Edge, Point[]> | undefined {
  let occupied: Band[] = selected === undefined ? [] : frozenBands(ordered, selected);
  let routes: Map<Edge, Point[]> | undefined;
  let depth = SHARED_PORT_LOOP_GAP;
  let nextFree = SHARED_PORT_LOOP_GAP;
  for (const e of ordered) {
    if (!isTableRowLoop(e)) continue;
    const width = tableRowLaneWidth(e);
    if (selected === undefined || selected.has(e)) {
      let lane = Math.max(depth, nextFree);
      while (occupied.length > 0 && lane + width > (occupied[0] as Band).near) {
        lane = Math.max(lane, (occupied[0] as Band).far);
        occupied = occupied.slice(1);
      }
      routes ??= new Map();
      routes.set(e, tableRowRoute(e, lane));
      nextFree = lane + width;
    }
    depth += width;
  }
  return routes;
}

/** Go's `tableRowLaneWidth`. */
function tableRowLaneWidth(e: Edge): number {
  if (e.label !== undefined) return SHARED_PORT_LOOP_GAP + e.label.width;
  return SHARED_PORT_LOOP_GAP;
}

/** Go's `loops.IsTableRowLoop`: a self-edge of a table with a row at one end at least. */
export function isTableRowLoop(e: Edge): boolean {
  return isLoop(e) && hasTableColumn(e) && e.from.shape.numColumns > 0;
}

/**
 * Go's `tableRowRoute`: a lane outside the table that keeps each named row. A row to itself
 * comes back on the opposite side.
 */
function tableRowRoute(e: Edge, gap: number): Point[] {
  const n = e.from;
  const topLeft = n.topLeft;
  if (topLeft === undefined) throw new GoPanic('TALA table loop host has no position');
  const left = topLeft.x - gap;
  const rowPort = (side: Orientation, index: number): Point => {
    const p = tableColumnPortValue(n.shape, side, index);
    return p === undefined ? { x: 0, y: 0 } : { x: p.x, y: p.y };
  };
  const fromIndex = e.fromTableColumnIndex;
  const toIndex = e.toTableColumnIndex;
  if (fromIndex === undefined || toIndex === undefined) {
    // A top port for the table-level end of a mixed reference.
    const index = (fromIndex ?? toIndex) as number;
    const row = rowPort(Orientation.Left, index);
    const top = { x: topLeft.x + round(n.width / 4), y: topLeft.y };
    const points = [
      row,
      { x: left, y: row.y },
      { x: left, y: top.y - gap },
      { x: top.x, y: top.y - gap },
      top,
    ];
    if (fromIndex === undefined) points.reverse();
    return points;
  }
  const from = rowPort(Orientation.Left, fromIndex);
  let to = rowPort(Orientation.Left, toIndex);
  if (from.y !== to.y) {
    return [from, { x: left, y: from.y }, { x: left, y: to.y }, to];
  }
  to = rowPort(Orientation.Right, toIndex);
  let across = topLeft.y - gap;
  if (from.y > center(n).y) across = topLeft.y + n.height + gap;
  const right = to.x + gap;
  return [
    from,
    { x: left, y: from.y },
    { x: left, y: across },
    { x: right, y: across },
    { x: right, y: to.y },
    to,
  ];
}

/** Go's `arrowheadScore` of `edgesInOrder`: `->` first, then `<->`, then `--`. */
function arrowheadScore(e: Edge): number {
  if (hasSourceArrow(e) !== hasTargetArrow(e)) return 0;
  if (hasSourceArrow(e)) return 1;
  return 2;
}

function labelArea(e: Edge): number {
  return e.label === undefined ? 0 : e.label.width * e.label.height;
}

/**
 * Go's `edgesInOrder`: a copy of `edges` by arrowheads, then by label area, so the smallest
 * labels take the routes closest to the shape. Go sorts with `xsort.StableFunc`, and so does the
 * port: the comparison is not transitive, so only Go's stable algorithm leaves Go's order.
 */
export function edgesInOrder(edges: readonly Edge[]): Edge[] {
  const sortedEdges = [...edges];
  sortStableFunc(sortedEdges, (a, b) => {
    if (hasSourceArrow(a) !== hasSourceArrow(b) || hasTargetArrow(a) !== hasTargetArrow(b)) {
      const aScore = arrowheadScore(a);
      const bScore = arrowheadScore(b);
      if (aScore < bScore) return -1;
      if (bScore < aScore) return 1;
      return 0;
    }
    const aArea = labelArea(a);
    const bArea = labelArea(b);
    if (aArea < bArea) return -1;
    if (bArea < aArea) return 1;
    return 0;
  });
  return sortedEdges;
}

/** Go's `findLoopPortsForEdge`: a pair with the same arrowheads, else an open one, else alike. */
function findLoopPortsForEdge(
  e: Edge,
  availablePorts: readonly LoopPorts[]
): LoopPorts | undefined {
  for (const ports of availablePorts) {
    if (
      ports.hasSourceArrowhead !== undefined &&
      ports.hasTargetArrowhead !== undefined &&
      ports.sourceArrowhead === e.sourceArrowhead &&
      ports.targetArrowhead === e.targetArrowhead
    ) {
      return ports;
    }
  }
  for (const ports of availablePorts) {
    if (ports.hasSourceArrowhead === undefined && ports.hasTargetArrowhead === undefined) {
      return ports;
    }
  }
  for (const ports of availablePorts) {
    if (
      ports.hasSourceArrowhead !== undefined &&
      ports.hasTargetArrowhead !== undefined &&
      ports.hasSourceArrowhead === hasSourceArrow(e) &&
      ports.hasTargetArrowhead === hasTargetArrow(e)
    ) {
      return ports;
    }
  }
  return undefined;
}

/** Go's `makeLoopPorts`: the four corner pairs, each of the closest ports of its two sides. */
function makeLoopPorts(n: Node): LoopPorts[] {
  const ports = nodePorts(n);
  const topIndices = portIndices(n.shape, Orientation.Top);
  const rightIndices = portIndices(n.shape, Orientation.Right);
  const bottomIndices = portIndices(n.shape, Orientation.Bottom);
  const leftIndices = portIndices(n.shape, Orientation.Left);

  const [trTop, trRight] = closestPorts(ports, topIndices, rightIndices);
  const [blBottom, blLeft] = closestPorts(ports, bottomIndices, leftIndices);
  const [ltLeft, ltTop] = closestPorts(ports, leftIndices, topIndices);
  const [brRight, brBottom] = closestPorts(ports, rightIndices, bottomIndices);

  return [
    newLoopPorts(ltLeft, ltTop, Orientation.Left, Orientation.Top),
    newLoopPorts(trTop, trRight, Orientation.Top, Orientation.Right),
    newLoopPorts(blBottom, blLeft, Orientation.Bottom, Orientation.Left),
    newLoopPorts(brRight, brBottom, Orientation.Right, Orientation.Bottom),
  ];
}

/** Go's `closestPorts`: copies of the closest pair, the zero points when a side has none. */
function closestPorts(
  ports: readonly Point[],
  sideA: readonly number[],
  sideB: readonly number[]
): [Point, Point] {
  let closestA: Point = { x: 0, y: 0 };
  let closestB: Point = { x: 0, y: 0 };
  let minDistance = Infinity;
  for (const indexA of sideA) {
    for (const indexB of sideB) {
      const pa = ports[indexA];
      const pb = ports[indexB];
      if (pa === undefined || pb === undefined) throw new GoPanic('port index out of range');
      const d = euclideanDistance(pa.x, pa.y, pb.x, pb.y);
      if (d < minDistance) {
        minDistance = d;
        closestA = pa;
        closestB = pb;
      }
    }
  }
  return [
    { x: closestA.x, y: closestA.y },
    { x: closestB.x, y: closestB.y },
  ];
}

/** Go's `routeLoop`: port, bend, corner, bend, port. */
function routeLoop(ports: LoopPorts): Point[] {
  const p1 = makeBendPoint(ports.from, ports.fromDirection, ports);
  const p2 = makeBendPoint(ports.to, ports.toDirection, ports);
  const intersection = makeIntersectionPoint(p1, p2, ports.fromDirection);
  return [ports.from, p1, intersection, p2, ports.to];
}

/** Go's `makeBendPoint`. Go returns nil for a diagonal direction, which never comes. */
function makeBendPoint(port: Point, dir: Orientation, offsets: LoopPorts): Point {
  switch (dir) {
    case Orientation.Top:
      return { x: port.x, y: port.y - offsets.verticalOffset - SHARED_PORT_LOOP_GAP };
    case Orientation.Bottom:
      return { x: port.x, y: port.y + offsets.verticalOffset + SHARED_PORT_LOOP_GAP };
    case Orientation.Left:
      return { x: port.x - offsets.horizontalOffset - SHARED_PORT_LOOP_GAP, y: port.y };
    case Orientation.Right:
      return { x: port.x + offsets.horizontalOffset + SHARED_PORT_LOOP_GAP, y: port.y };
    case Orientation.TopLeft:
    case Orientation.TopRight:
    case Orientation.BottomLeft:
    case Orientation.BottomRight:
    case Orientation.NONE:
      throw new GoPanic('TALA loop port has a diagonal direction');
  }
}

/** Go's `makeIntersectionPoint`. */
function makeIntersectionPoint(from: Point, to: Point, fromDirection: Orientation): Point {
  if (!isVertical(fromDirection)) return { x: from.x, y: to.y };
  return { x: to.x, y: from.y };
}

/** Go's `computeEdgeOffset`: where the next loop at this corner goes, past `edge` and its label. */
function computeEdgeOffset(edge: Edge): { vertical: number; horizontal: number } {
  const points = edge.points;
  const at = (i: number): Point => points[i] as Point;
  const last = points.length - 1;
  let vertical: number;
  let horizontal: number;
  if (at(0).x === at(1).x) {
    vertical = Math.abs(at(0).y - at(1).y);
    horizontal = Math.abs(at(last).x - at(last - 1).x);
  } else {
    vertical = Math.abs(at(last).y - at(last - 1).y);
    horizontal = Math.abs(at(0).x - at(1).x);
  }
  if (edge.label !== undefined) {
    vertical += edge.label.height;
    horizontal += edge.label.width;
  }
  return { vertical, horizontal };
}
