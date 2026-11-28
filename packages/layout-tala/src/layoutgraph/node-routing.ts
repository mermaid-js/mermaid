// Ported from d2 d2layouts/d2talalayout/internal/layoutgraph (d2 411e9ce52): the node geometry
// that routing's visibility graph reads (#1474). From node.go: `adjacent`, `center`,
// `isPointNear`, `isPointOnNode` (exported as `ContainsPointOnBox`), `orientation`,
// `passesThrough` with `segmentIntersectsBox`, `isVisibilityGraphCandidate`, `IsBlocked`, `mirror`, `transpose` and `ContainerDirection`. From hierarchy_access.go:
// `IsTable`. From hierarchy.go: `HierarchyLevel`. From sequence.go: `First` and `Last`. From
// tree.go: `isSentinelEdgeSource` and `sentinelNode`. From geometry_policy.go:
// `MinPortClearance`, `MinRouteNodeClearance` and `TreeParentSpacing`. Placement calls several
// of these too; its ticket imports them from here.

import { Orientation } from '../geo/orientation.ts';
import type { Point } from '../geo/point.ts';
import { newPoint, transposePoint } from '../geo/point.ts';
import { KIND_TYPES } from '../nodeshape/shape.ts';
import type { Edge } from './edge.ts';
import { direction } from './graph.ts';
import type { Graph } from './graph.ts';
import { owningContainer } from './node.ts';
import type { Node } from './node.ts';
import type { Sequence } from './sequence.ts';
import type { Tree } from './tree.ts';

/** Go's `MinPortClearance`: keeps the first route bend away from its port. */
export const MIN_PORT_CLEARANCE = 20.0;
/** Go's `MinRouteNodeClearance`: keeps visibility-graph points away from node bounds. */
export const MIN_ROUTE_NODE_CLEARANCE = 20.0;
/** Go's `TreeParentSpacing`. */
export const TREE_PARENT_SPACING = 100.0;

const TABLE_KIND = KIND_TYPES.indexOf('Table');

/** A placed node's top-left corner. Go dereferences the pointer; unset is a bug there too. */
function tl(node: Node): Point {
  return node.topLeft as Point;
}

/** Go's `(*Node).IsTable`. */
export function isTable(node: Node): boolean {
  return node.shape.kind === TABLE_KIND;
}

/** Go's `(*Node).adjacent` (exported as `Adjacent`): the other end of `edge`. */
export function adjacent(node: Node, edge: Edge): Node {
  return node === edge.from ? edge.to : edge.from;
}

/** Go's `(*Node).center` (exported as `Center`). */
export function nodeCenter(node: Node): Point {
  return newPoint(tl(node).x + node.width / 2, tl(node).y + node.height / 2);
}

/** Go's `(*Node).isPointNear` (`IsPointNear`): within the route clearance of the box. */
export function isPointNear(node: Node, point: Point): boolean {
  const t = tl(node);
  return (
    t.x - MIN_ROUTE_NODE_CLEARANCE <= point.x &&
    t.x + node.width + MIN_ROUTE_NODE_CLEARANCE >= point.x &&
    t.y - MIN_ROUTE_NODE_CLEARANCE <= point.y &&
    t.y + node.height + MIN_ROUTE_NODE_CLEARANCE >= point.y
  );
}

/** Go's `(*Node).isPointOnNode` (`ContainsPointOnBox`): inside the closed box. */
export function containsPointOnBox(node: Node, point: Point): boolean {
  const t = tl(node);
  return (
    t.x <= point.x && t.x + node.width >= point.x && t.y <= point.y && t.y + node.height >= point.y
  );
}

/** Go's `(*Node).orientation` (`Orientation`): where `other` lies, seen from `node`. */
export function nodeOrientation(node: Node, other: Node): Orientation {
  if (node.topLeft === undefined || other.topLeft === undefined) return Orientation.NONE;
  const a = node.topLeft;
  const b = other.topLeft;
  if (a.y + node.height < b.y) {
    if (a.x + node.width < b.x) return Orientation.TopLeft;
    if (b.x + other.width < a.x) return Orientation.TopRight;
    return Orientation.Top;
  }
  if (b.y + other.height < a.y) {
    if (a.x + node.width < b.x) return Orientation.BottomLeft;
    if (b.x + other.width < a.x) return Orientation.BottomRight;
    return Orientation.Bottom;
  }
  if (b.x + other.width < a.x) return Orientation.Right;
  if (a.x + node.width < b.x) return Orientation.Left;
  return Orientation.NONE;
}

/** Go's `(*Node).passesThrough` (`PassesThrough`): the segment crosses the node's box. */
export function passesThrough(node: Node, p1: Point, p2: Point): boolean {
  return segmentIntersectsNodeBox(p1, p2, node);
}

/** A box's sides, low before high on each axis. */
export interface Sides {
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
}

/**
 * The sides `segmentIntersectsBox` derives from a node: sorted on each axis, or `undefined`
 * for an unplaced node or a NaN side, which no segment meets.
 */
export function nodeSides(node: Node): Sides | undefined {
  if (node.topLeft === undefined) return undefined;
  let left = node.topLeft.x;
  let right = node.topLeft.x + node.width;
  if (left > right) [left, right] = [right, left];
  let top = node.topLeft.y;
  let bottom = node.topLeft.y + node.height;
  if (top > bottom) [top, bottom] = [bottom, top];
  if ([left, right, top, bottom].some(Number.isNaN)) return undefined;
  return { left, right, top, bottom };
}

/** Both ends lie outside the same side: the segment cannot meet the box. */
export function outsideOneSide(p1: Point, p2: Point, s: Sides): boolean {
  return (
    (p1.x < s.left && p2.x < s.left) ||
    (p1.x > s.right && p2.x > s.right) ||
    (p1.y < s.top && p2.y < s.top) ||
    (p1.y > s.bottom && p2.y > s.bottom)
  );
}

/**
 * Go's layoutgraph `segmentIntersectsBox` (node.go): whether the segment crosses the closed
 * box. A tangency in one point does not count; a run along a side does.
 */
export function segmentIntersectsNodeBox(
  p1: Point | undefined,
  p2: Point | undefined,
  box: Node | undefined
): boolean {
  if (p1 === undefined || p2 === undefined || box === undefined) return false;
  const s = nodeSides(box);
  if (s === undefined || outsideOneSide(p1, p2, s)) return false;
  const contains = (p: Point) => s.left <= p.x && p.x <= s.right && s.top <= p.y && p.y <= s.bottom;
  if (contains(p1) || contains(p2)) return true;
  return clipsOpenInterval(p1, p2, s.left, s.right, s.top, s.bottom);
}

/**
 * The clipping half of Go's `segmentIntersectsBox`: clip the segment against the box on each
 * axis and report a clipped interval of positive length.
 */
export function clipsOpenInterval(
  p1: Point,
  p2: Point,
  left: number,
  right: number,
  top: number,
  bottom: number
): boolean {
  let tEnter = 0.0;
  let tExit = 1.0;
  const clipAxis = (start: number, delta: number, minCoord: number, maxCoord: number) => {
    if (delta === 0) return minCoord <= start && start <= maxCoord;
    let t1 = (minCoord - start) / delta;
    let t2 = (maxCoord - start) / delta;
    if (t1 > t2) [t1, t2] = [t2, t1];
    tEnter = goMax(tEnter, t1);
    tExit = goMin(tExit, t2);
    return tEnter <= tExit;
  };
  if (!clipAxis(p1.x, p2.x - p1.x, left, right) || !clipAxis(p1.y, p2.y - p1.y, top, bottom)) {
    return false;
  }
  return tEnter < tExit;
}

/** Go's `math.Max`: NaN wins, and +0 is above -0. `Math.max` agrees on both. */
const goMax = Math.max;
/** Go's `math.Min`: NaN wins, and -0 is below +0. `Math.min` agrees on both. */
const goMin = Math.min;

/** Go's `(*Node).isVisibilityGraphCandidate` (`VisibilityGraphCandidate`). */
export function isVisibilityGraphCandidate(
  node: Node,
  isHorizontal: boolean,
  checkSide: boolean,
  includeSizes: boolean,
  other: Node,
  padding: number
): boolean {
  const a = tl(node);
  const b = tl(other);
  if (isHorizontal) {
    if (checkSide && a.x >= b.x) return false;
    return spanCandidate(a.y, node.height, b.y, other.height, includeSizes, padding);
  }
  if (checkSide && a.y >= b.y) return false;
  return spanCandidate(a.x, node.width, b.x, other.width, includeSizes, padding);
}

function spanCandidate(
  start: number,
  size: number,
  otherStart: number,
  otherSize: number,
  includeSizes: boolean,
  padding: number
): boolean {
  if (includeSizes) {
    if (start > otherStart + otherSize + padding) return false;
    return !(start + size + padding < otherStart);
  }
  if (start > otherStart) return false;
  return !(start < otherStart);
}

/**
 * Go's `(*Node).IsBlocked`: `node` stands between `nodeA` and `nodeB` (in that order along
 * the axis) and covers the span they share across it.
 */
export function isBlocked(
  node: Node,
  nodeA: Node,
  nodeB: Node,
  includeSizes: boolean,
  isHorizontal: boolean
): boolean {
  const along = (n: Node): Span =>
    isHorizontal ? { start: tl(n).x, size: n.width } : { start: tl(n).y, size: n.height };
  const across = (n: Node): Span =>
    isHorizontal ? { start: tl(n).y, size: n.height } : { start: tl(n).x, size: n.width };
  if (!isBetween(along(node), along(nodeA), along(nodeB), includeSizes)) return false;
  return covers(across(node), across(nodeA), across(nodeB), includeSizes);
}

/** A box's extent on one axis. */
interface Span {
  readonly start: number;
  readonly size: number;
}

/** `n` lies between `a` and `b` along the axis (after `a`'s end and before `b`, with sizes). */
function isBetween(n: Span, a: Span, b: Span, includeSizes: boolean): boolean {
  if (includeSizes) return n.start >= a.start + a.size && n.start + n.size <= b.start;
  return n.start >= a.start && n.start <= b.start;
}

/** `n` covers the stretch `a` and `b` share across the axis. */
function covers(n: Span, a: Span, b: Span, includeSizes: boolean): boolean {
  const top = Math.max(a.start, b.start);
  if (includeSizes) {
    return n.start <= top && n.start + n.size >= Math.min(a.start + a.size, b.start + b.size);
  }
  return n.start <= top && n.start >= Math.min(a.start, b.start);
}

/**
 * Go's `(*Node).mirror` (exported as `Mirror`): reflects the node over the axes, keeping its
 * loop offsets on the same sides of its box.
 */
export function mirrorNode(node: Node, x: boolean, y: boolean): void {
  let top = 0;
  let bottom = 0;
  let left = 0;
  let right = 0;
  if (node.loopOffsets !== undefined && node.loopOffsets.size > 0) {
    top = node.loopOffsets.get(Orientation.Top) ?? 0;
    left = node.loopOffsets.get(Orientation.Left) ?? 0;
    right = node.loopOffsets.get(Orientation.Right) ?? 0;
    bottom = node.loopOffsets.get(Orientation.Bottom) ?? 0;
  }
  const t = tl(node);
  if (x) t.x = -t.x - node.width + left - right;
  if (y) t.y = -t.y - node.height + top - bottom;
}

/** Go's `(*Node).transpose` (exported as `Transpose`): swaps the axes of box and spacings. */
export function transposeNode(node: Node): void {
  [node.width, node.height] = [node.height, node.width];
  transposePoint(node.topLeft);
  const { padding, margin } = node;
  [padding.left, padding.top] = [padding.top, padding.left];
  [padding.right, padding.bottom] = [padding.bottom, padding.right];
  [margin.left, margin.top] = [margin.top, margin.left];
  [margin.right, margin.bottom] = [margin.bottom, margin.right];
}

/** Go's `(*Node).ContainerDirection`: the direction of the node's owning container. */
export function containerDirection(node: Node): Orientation {
  return direction(node.graph as Graph, owningContainer(node));
}

/** Go's `(*Node).HierarchyLevel`: the node's level in its hierarchy (0 when it has none). */
export function hierarchyLevel(node: Node): number {
  return node.hierarchy?.levels.get(node) ?? 0;
}

/** Go's `(*Sequence).First`. */
export function sequenceFirst(sequence: Sequence): Node {
  return sequence.nodes[0] as Node;
}

/** Go's `(*Sequence).Last`. */
export function sequenceLast(sequence: Sequence): Node {
  return sequence.nodes[sequence.nodes.length - 1] as Node;
}

/** Go's `(*Tree).isSentinelEdgeSource`: the tree's node is the source of its sentinel edge. */
export function isSentinelEdgeSource(tree: Tree): boolean {
  return tree.sentinelEdge?.from === tree.node;
}

/** Go's `(*Tree).sentinelNode` (exported as `SentinelNode`): the other end of the sentinel edge. */
export function sentinelNode(tree: Tree): Node {
  const edge = tree.sentinelEdge as Edge;
  return isSentinelEdgeSource(tree) ? edge.to : edge.from;
}
