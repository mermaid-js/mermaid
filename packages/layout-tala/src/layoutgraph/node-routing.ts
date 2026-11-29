// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/layoutgraph),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/layoutgraph (d2 411e9ce52): the node geometry
// that routing's visibility graph reads (#1474) beyond what node-geometry.ts (#1470) has. From
// node.go: `isPointNear`, `isPointOnNode` (exported as `ContainsPointOnBox`),
// `isVisibilityGraphCandidate`, `IsBlocked`, `mirror` and `transpose`. From hierarchy.go:
// `HierarchyLevel`. From sequence.go: `First` and `Last`. From tree.go: `isSentinelEdgeSource`
// and `sentinelNode`.

import { Orientation } from '../geo/orientation.ts';
import type { Point } from '../geo/point.ts';
import { transposePoint } from '../geo/point.ts';
import type { Edge } from './edge.ts';
import type { Node } from './node.ts';
import type { Sequence } from './sequence.ts';
import { MIN_ROUTE_NODE_CLEARANCE } from './geometry-policy.ts';
import type { Tree } from './tree.ts';

/** A placed node's top-left corner. Go dereferences the pointer; unset is a bug there too. */
function tl(node: Node): Point {
  return node.topLeft as Point;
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
