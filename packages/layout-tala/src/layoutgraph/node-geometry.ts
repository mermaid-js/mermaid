// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/layoutgraph),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/layoutgraph (d2 411e9ce52): what a node says
// about its place, as placement scoring asks it. From node.go: `center`, `orientation`,
// `overlapsAlongDimension`, `overlapsLine`, `containsPoint`, `passesThrough`
// (`segmentIntersectsBox`), `intersects`, `distanceTo` (`distanceBetweenBoxes`), `area`,
// `containerLevel`, `nearestSharedAncestor`, `adjacent` and `ContainerDirection`;
// `isDescendantOf` is from layout.go, and `IsContainer`, `IsTable` and `IsClusterVessel` are
// from hierarchy_access.go and tree_access.go. Go's `container()` is `owningContainer` in
// `node.ts`.

import { Orientation } from '../geo/orientation.ts';
import { newPoint } from '../geo/point.ts';
import type { Point } from '../geo/point.ts';
import { euclideanDistance } from '../geo/route.ts';
import { SHAPE_TYPES } from '../nodeshape/shape-types.ts';
import type { Edge } from './edge.ts';
import { direction } from './graph.ts';
import type { Graph } from './graph.ts';
import { ancestryParent } from './graph-walk.ts';
import { compareEntityIds } from './id.ts';
import { owningContainer } from './node.ts';
import type { Node } from './node.ts';

/** Go's `(*Node).IsContainer`. */
export function isContainerNode(node: Node | undefined): boolean {
  return node?.isContainer === true;
}

/** Go's `(*Node).IsTable`. */
export function isTable(node: Node): boolean {
  return node.shape.type === SHAPE_TYPES.Table;
}

/** Go's `(*Node).IsClusterVessel`. */
export function isClusterVessel(node: Node | undefined): boolean {
  return node?.isClusterVessel === true;
}

/** Go's `(*Node).EffectiveContainer`: the node's active layout container. */
export function effectiveContainer(node: Node | undefined): Node | undefined {
  return node === undefined ? undefined : owningContainer(node);
}

/** Go's `(*Node).adjacent`: the other end of `edge`. */
export function adjacent(node: Node, edge: Edge): Node {
  return node === edge.from ? edge.to : edge.from;
}

/** Go's `(*Node).center`. The node has a position. */
export function center(node: Node): Point {
  const topLeft = node.topLeft as Point;
  return newPoint(topLeft.x + node.width / 2, topLeft.y + node.height / 2);
}

/** Go's `(*Node).area`. */
export function area(node: Node): number {
  return node.width * node.height;
}

/** Orders two optional nodes by presence (`undefined` first) and entity id. */
export function compareNodeIdentity(a: Node | undefined, b: Node | undefined): number {
  if (a === undefined) return b === undefined ? 0 : -1;
  if (b === undefined) return 1;
  return compareEntityIds(a.id, b.id);
}

/** Go's `(*Node).isDescendantOf`, for a possibly unset node and ancestor. */
export function isDescendantOf(
  maybeDescendant: Node | undefined,
  maybeAncestor: Node | undefined
): boolean {
  for (let current = maybeDescendant; current !== undefined; current = ancestryParent(current)) {
    if (maybeAncestor === current) return true;
  }
  return maybeAncestor === undefined;
}

/** Go's `(*Node).containerLevel`: 1 for a top-level node. */
export function containerLevel(node: Node | undefined): number {
  let level = 0;
  for (let curr = node; curr !== undefined; curr = owningContainer(curr)) level++;
  return level;
}

/**
 * Go's `(*Node).nearestSharedAncestor`: the most nested container that is an ancestor of both
 * nodes, or unset.
 */
export function nearestSharedAncestor(node: Node, otherNode: Node): Node | undefined {
  let container = owningContainer(node);
  let otherContainer = owningContainer(otherNode);
  if (container === undefined || otherContainer === undefined) return undefined;
  let nLevel = containerLevel(node);
  let otherLevel = containerLevel(otherNode);

  while (container !== otherContainer) {
    if (nLevel === otherLevel) {
      container = owningContainer(container);
      nLevel--;
      otherContainer = owningContainer(otherContainer);
      otherLevel--;
    } else if (nLevel > otherLevel) {
      container = owningContainer(container);
      nLevel--;
    } else {
      otherContainer = owningContainer(otherContainer);
      otherLevel--;
    }
    if (container === undefined || otherContainer === undefined) return undefined;
  }
  return container;
}

/** Go's `(*Node).ContainerDirection`: the layout direction of the node's owning container. */
export function containerDirection(node: Node): Orientation {
  return direction(node.graph as Graph, owningContainer(node));
}

/**
 * Go's `(*Node).orientation`: where `node` lies relative to `otherNode` (`Left` when `node` is
 * to the left of it), or `NONE` when the boxes overlap or one has no position.
 */
export function orientation(node: Node, otherNode: Node): Orientation {
  const a = node.topLeft;
  const b = otherNode.topLeft;
  if (a === undefined || b === undefined) return Orientation.NONE;
  if (a.y + node.height < b.y) {
    if (a.x + node.width < b.x) return Orientation.TopLeft;
    if (b.x + otherNode.width < a.x) return Orientation.TopRight;
    return Orientation.Top;
  }
  if (b.y + otherNode.height < a.y) {
    if (a.x + node.width < b.x) return Orientation.BottomLeft;
    if (b.x + otherNode.width < a.x) return Orientation.BottomRight;
    return Orientation.Bottom;
  }
  if (b.x + otherNode.width < a.x) return Orientation.Right;
  if (a.x + node.width < b.x) return Orientation.Left;
  return Orientation.NONE;
}

/**
 * One axis of Go's `overlapsAlongDimension`: the two ranges overlap (with their sizes) or start
 * at the same place (without). A NaN never excludes, as in Go's chain of comparisons.
 */
function overlapsOnAxis(
  aStart: number,
  aSize: number,
  bStart: number,
  bSize: number,
  includeSizes: boolean
): boolean {
  if (includeSizes) return !(aStart > bStart + bSize) && !(aStart + aSize < bStart);
  return !(aStart > bStart) && !(aStart < bStart);
}

/** Go's `(*Node).overlapsAlongDimension`. Both nodes have a position. */
export function overlapsAlongDimension(
  n1: Node,
  n2: Node,
  isHorizontalDimension: boolean,
  includeSizes: boolean
): boolean {
  const a = n1.topLeft as Point;
  const b = n2.topLeft as Point;
  return isHorizontalDimension
    ? overlapsOnAxis(a.y, n1.height, b.y, n2.height, includeSizes)
    : overlapsOnAxis(a.x, n1.width, b.x, n2.width, includeSizes);
}

/** Go's `(*Node).containsPoint` (`ContainsPoint`): `p` is inside the node's box widened by `delta`. */
export function containsPoint(node: Node, p: Point, delta: number): boolean {
  const topLeft = node.topLeft as Point;
  return (
    topLeft.x - delta <= p.x &&
    topLeft.x + node.width + delta >= p.x &&
    topLeft.y - delta <= p.y &&
    topLeft.y + node.height + delta >= p.y
  );
}

/** Go's `orientation(p, q, r)` of node.go: positive for a clockwise turn. */
function turn(p: Point, q: Point, r: Point): number {
  const pqX = q.x - p.x;
  const pqY = q.y - p.y;
  const prX = r.x - p.x;
  const prY = r.y - p.y;
  return pqY * prX - pqX * prY;
}

function straddlesLine(side1: number, side2: number): boolean {
  return side1 === 0 || side2 === 0 || side1 < 0 !== side2 < 0;
}

function closedIntervalsOverlap(a1: number, a2: number, b1: number, b2: number): boolean {
  const aMin = Math.min(a1, a2);
  const aMax = Math.max(a1, a2);
  const bMin = Math.min(b1, b2);
  const bMax = Math.max(b1, b2);
  return aMin <= bMax && bMin <= aMax;
}

/** Go's `intersects` of node.go: two closed segments share a point. */
function intersects(p1: Point, q1: Point, p2: Point, q2: Point): boolean {
  const p2Side = turn(p1, q1, p2);
  const q2Side = turn(p1, q1, q2);
  const p1Side = turn(p2, q2, p1);
  const q1Side = turn(p2, q2, q1);
  if (p2Side === 0 && q2Side === 0 && p1Side === 0 && q1Side === 0) {
    return (
      closedIntervalsOverlap(p1.x, q1.x, p2.x, q2.x) &&
      closedIntervalsOverlap(p1.y, q1.y, p2.y, q2.y)
    );
  }
  return straddlesLine(p2Side, q2Side) && straddlesLine(p1Side, q1Side);
}

/** Go's `(*Node).overlapsLine`: the line from `p1` to `p2` touches the node's widened box. */
export function overlapsLine(node: Node, p1: Point, p2: Point, delta: number): boolean {
  if (containsPoint(node, p1, delta) || containsPoint(node, p2, delta)) return true;
  const topLeft = node.topLeft as Point;
  const l = topLeft.x - delta;
  const r = topLeft.x + node.width + delta;
  const t = topLeft.y - delta;
  const b = topLeft.y + node.height + delta;
  const tl = newPoint(l, t);
  const br = newPoint(r, b);
  const tr = newPoint(r, t);
  const bl = newPoint(l, b);
  return (
    intersects(tl, tr, p1, p2) ||
    intersects(tr, br, p1, p2) ||
    intersects(br, bl, p1, p2) ||
    intersects(bl, tl, p1, p2)
  );
}

/** A box with its sides in order, as `segmentIntersectsBox` reads it. */
export interface Sides {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

/** The sides of the node's box, or `undefined` when one is NaN (it cannot contain a point). */
export function orderedSides(node: Node, topLeft: Point): Sides | undefined {
  let left = topLeft.x;
  let right = topLeft.x + node.width;
  if (left > right) [left, right] = [right, left];
  let top = topLeft.y;
  let bottom = topLeft.y + node.height;
  if (top > bottom) [top, bottom] = [bottom, top];
  if (Number.isNaN(left) || Number.isNaN(right) || Number.isNaN(top) || Number.isNaN(bottom)) {
    return undefined;
  }
  return { left, right, top, bottom };
}

/** Both ends of a segment lie beyond the same end of `[lo, hi]`. */
export function bothBeyond(a: number, b: number, lo: number, hi: number): boolean {
  return (a < lo && b < lo) || (a > hi && b > hi);
}

/**
 * Go's `segmentIntersectsBox` clip: the segment from `p1` to `p2`, both outside the box,
 * crosses it. A zero-length clipped interval is a single-point tangency, not a crossover.
 */
export function clipsBox(p1: Point, p2: Point, sides: Sides): boolean {
  let tEnter = 0;
  let tExit = 1;
  const clipAxis = (start: number, delta: number, minCoord: number, maxCoord: number): boolean => {
    if (delta === 0) return minCoord <= start && start <= maxCoord;
    let t1 = (minCoord - start) / delta;
    let t2 = (maxCoord - start) / delta;
    if (t1 > t2) [t1, t2] = [t2, t1];
    tEnter = Math.max(tEnter, t1);
    tExit = Math.min(tExit, t2);
    return tEnter <= tExit;
  };
  if (!clipAxis(p1.x, p2.x - p1.x, sides.left, sides.right)) return false;
  if (!clipAxis(p1.y, p2.y - p1.y, sides.top, sides.bottom)) return false;
  return tEnter < tExit;
}

/** Go's `(*Node).passesThrough` (`segmentIntersectsBox`): the segment enters the node's box. */
export function passesThrough(node: Node, p1: Point | undefined, p2: Point | undefined): boolean {
  if (p1 === undefined || p2 === undefined || node.topLeft === undefined) return false;
  const sides = orderedSides(node, node.topLeft);
  if (sides === undefined) return false;
  // Reject a segment only when both ends lie outside the same side of the box.
  if (bothBeyond(p1.x, p2.x, sides.left, sides.right)) return false;
  if (bothBeyond(p1.y, p2.y, sides.top, sides.bottom)) return false;
  const contains = (p: Point): boolean =>
    sides.left <= p.x && p.x <= sides.right && sides.top <= p.y && p.y <= sides.bottom;
  if (contains(p1) || contains(p2)) return true;
  return clipsBox(p1, p2, sides);
}

function intervalGap(aStart: number, aEnd: number, bStart: number, bEnd: number): number {
  if (aEnd < bStart) return bStart - aEnd;
  if (bEnd < aStart) return aStart - bEnd;
  return 0;
}

/** A box with a position, as `distanceBetweenBoxes` takes it. */
export interface PlacedBox {
  topLeft: Point;
  width: number;
  height: number;
}

/**
 * Go's `distanceBetweenBoxes` of node.go: the shortest distance between two closed boxes, 0
 * when they overlap or touch.
 */
export function distanceBetweenBoxes(b1: PlacedBox, b2: PlacedBox): number {
  const dx = intervalGap(
    b1.topLeft.x,
    b1.topLeft.x + b1.width,
    b2.topLeft.x,
    b2.topLeft.x + b2.width
  );
  const dy = intervalGap(
    b1.topLeft.y,
    b1.topLeft.y + b1.height,
    b2.topLeft.y,
    b2.topLeft.y + b2.height
  );
  return euclideanDistance(0, 0, dx, dy);
}

/** Go's `(*Node).distanceTo`: the shortest distance between the boxes (or origins). */
export function distanceTo(nodeA: Node, nodeB: Node, includeSizes: boolean): number {
  return distanceBetweenBoxes(
    {
      topLeft: nodeA.topLeft as Point,
      width: includeSizes ? nodeA.width : 0,
      height: includeSizes ? nodeA.height : 0,
    },
    {
      topLeft: nodeB.topLeft as Point,
      width: includeSizes ? nodeB.width : 0,
      height: includeSizes ? nodeB.height : 0,
    }
  );
}
