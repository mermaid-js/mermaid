// Ported from d2 d2layouts/d2talalayout/internal/layoutgraph/routing_access.go, node.go,
// edge.go and structure_api.go (d2 411e9ce52): what route search (#1475)
// asks of nodes and edges. Nodes: `PortsByOrientation`, `CenterPorts`, `MirroredPorts`,
// `OverlappingPorts` and `distance`. Edges: `IsDuplicateOf`, `EuclideanDistance`, `SourcePort`,
// `TargetPort`, `EquivalentStyles`, `IsBidirectional`, `IsUndirected`, `OwnArrowheadsMatch`,
// `MatchingArrowheads` and `DebugID`. `IsWithinBounds` is the routing stage's (#1476).
//
// Go's maps keyed by `geo.Point` (`MirroredPorts`, `OverlappingPorts`) are lists of points
// here: layoutgraph cannot use routing's `PointMap`, so a caller keys them.

import type { Orientation } from '../geo/orientation.ts';
import type { Point } from '../geo/point.ts';
import { GoPanic } from '../go-runtime/panic.ts';
import { centerPortIndices, mirroredPortIndices, portIndices } from '../nodeshape/ports.ts';
import { hasSourceArrow, hasTargetArrow } from './edge-arrows.ts';
import type { EDGE_STYLE_KEYS } from './edge-style.ts';
import type { Edge } from './edge.ts';
import type { Node } from './node.ts';
import { distanceTo, isDescendantOf } from './node-geometry.ts';
import { nodePorts } from './node-ports.ts';

const at = (ports: readonly Point[], index: number): Point => {
  const port = ports[index];
  if (port === undefined) throw new GoPanic(`TALA port ${index} is beyond the node's ports`);
  return port;
};

/** Go's `(Node).portsByOrientation`: the ports serving one side, in the shape's order. */
export function portsByOrientation(node: Node, orientation: Orientation): Point[] {
  const ports = nodePorts(node);
  return portIndices(node.shape, orientation).map((index) => at(ports, index));
}

/** Go's `(Node).centerPorts`: the middle port of each side. */
export function centerPorts(node: Node): Point[] {
  const ports = nodePorts(node);
  return centerPortIndices(node.shape).map((index) => at(ports, index));
}

/** Go's `(Node).mirroredPorts`: each port and its reflection, as pairs. */
export function mirroredPorts(node: Node): [Point, Point][] {
  const ports = nodePorts(node);
  return [...mirroredPortIndices(node.shape)].map(([index, mirror]) => [
    at(ports, index),
    at(ports, mirror),
  ]);
}

/**
 * Go's `(*Node).overlappingPorts`: the ports of `n1` that are also ports of `n2`, none when one
 * contains the other. A point may be listed more than once, where Go's map holds it once.
 */
export function overlappingPorts(n1: Node, n2: Node): Point[] {
  if (isDescendantOf(n1, n2) || isDescendantOf(n2, n1)) return [];
  const n2Ports = nodePorts(n2);
  return nodePorts(n1).filter((p) => n2Ports.some((q) => q.x === p.x && q.y === p.y));
}

/** Go's `(*Node).distanceBetweenCenters`: a twentieth of the smaller offset of the two axes. */
function distanceBetweenCenters(nodeA: Node, nodeB: Node, includeSizes: boolean): number {
  const c = 1.0 / 20.0;
  const a = nodeA.topLeft as Point;
  const b = nodeB.topLeft as Point;
  // With sizes, each axis offset is between centers, relative to the summed sizes.
  const offset = (p: number, q: number, sizeA: number, sizeB: number): number =>
    includeSizes ? Math.abs(p + sizeA / 2 - (q + sizeB / 2)) / (sizeA + sizeB) : Math.abs(p - q);
  const xCenter = offset(a.x, b.x, nodeA.width, nodeB.width);
  const yCenter = offset(a.y, b.y, nodeA.height, nodeB.height);
  return c * Math.min(xCenter, yCenter);
}

/** Go's `(*Node).distance`: the box distance plus the center term. */
export function nodeDistance(nodeA: Node, nodeB: Node, includeSizes: boolean): number {
  return (
    distanceTo(nodeA, nodeB, includeSizes) + distanceBetweenCenters(nodeA, nodeB, includeSizes)
  );
}

/** Go's `(*Edge).EuclideanDistance`: the distance of its ends, with their sizes. */
export function edgeEuclideanDistance(edge: Edge): number {
  return nodeDistance(edge.from, edge.to, true);
}

/** Go's `(*Edge).isDuplicateOf`: the same two ends, either way round. */
export function isDuplicateOf(edge: Edge, otherEdge: Edge): boolean {
  return (
    (otherEdge.to === edge.to && otherEdge.from === edge.from) ||
    (otherEdge.from === edge.to && otherEdge.to === edge.from)
  );
}

/** Go's `(*Edge).SourcePort`: the route's first point. */
export function sourcePort(edge: Edge): Point | undefined {
  return edge.points[0];
}

/** Go's `(*Edge).TargetPort`: the route's last point. */
export function targetPort(edge: Edge): Point | undefined {
  return edge.points[edge.points.length - 1];
}

/** The style keys Go's `stylesMatchOneWay` compares. */
const MATCHED_STYLES: readonly (typeof EDGE_STYLE_KEYS)[number][] = [
  'opacity',
  'stroke',
  'strokeWidth',
  'strokeDash',
  'animated',
];

/** Go's `(*Edge).EquivalentStyles`: the matched style attributes are equal where either has one. */
export function equivalentStyles(e1: Edge, e2: Edge): boolean {
  return MATCHED_STYLES.every((key) => {
    const a = e1.style[key];
    const b = e2.style[key];
    return (a === undefined && b === undefined) || (a !== undefined && a === b);
  });
}

/** Go's `(*Edge).IsBidirectional`: arrows at both ends. */
export function isBidirectional(edge: Edge): boolean {
  return hasSourceArrow(edge) && hasTargetArrow(edge);
}

/** Go's `(*Edge).IsUndirected`: no arrow at either end. */
export function isUndirected(edge: Edge): boolean {
  return !hasSourceArrow(edge) && !hasTargetArrow(edge);
}

/** Go's `(*Edge).ownArrowheadsMatch`. */
export function ownArrowheadsMatch(edge: Edge): boolean {
  return edge.sourceArrowhead === edge.targetArrowhead;
}

/** Go's `(*Edge).hasMatchingArrowheads`: the same arrowheads, either way round. */
export function matchingArrowheads(edge: Edge, otherEdge: Edge): boolean {
  return (
    (edge.sourceArrowhead === otherEdge.sourceArrowhead &&
      edge.targetArrowhead === otherEdge.targetArrowhead) ||
    (edge.sourceArrowhead === otherEdge.targetArrowhead &&
      edge.targetArrowhead === otherEdge.sourceArrowhead)
  );
}

/**
 * Go's `(*Edge).DebugID`, for error messages: `from -> to: label`. A node is named by its D2
 * id or its entity id; Go names cluster and sequence vessels by their members, which no error
 * of the port's specs reads.
 */
export function edgeDebugId(edge: Edge): string {
  const source = hasSourceArrow(edge);
  const target = hasTargetArrow(edge);
  let arrow = '-';
  if (source) arrow = '<' + arrow;
  if (target) arrow += '>';
  if (!source && !target) arrow += '-';
  const name = (node: Node, column: number | undefined): string => {
    const id = node.d2Id ?? String(node.id);
    return column === undefined ? id : `${id}[${column}]`;
  };
  const from = name(edge.from, edge.fromTableColumnIndex);
  const to = name(edge.to, edge.toTableColumnIndex);
  const label = edge.label === undefined ? '' : ': ' + edge.label.text;
  return `${from} ${arrow} ${to}${label}`;
}

/** Go's `(*Node).IsWithinBounds`: the node's box touches the box from `tl` to `br`. */
export function isWithinBounds(node: Node, tl: Point, br: Point): boolean {
  const topLeft = node.topLeft as Point;
  return !(
    topLeft.x > br.x ||
    topLeft.y > br.y ||
    topLeft.x + node.width < tl.x ||
    topLeft.y + node.height < tl.y
  );
}
