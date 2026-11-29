// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/placement/gapreduction.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/placement/gapreduction.go (d2 411e9ce52):
// `isBetween`, `nearestBetween`, `nearestBetweenConnected` and `nearestConnectedAhead`.
// cspell:ignore gapreduction

import type { Point } from '../geo/point.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { adjacent } from '../layoutgraph/node-geometry.ts';
import { deltaTo } from '../layoutgraph/node-overlap.ts';
import { owningContainer } from '../layoutgraph/node.ts';
import type { Node } from '../layoutgraph/node.ts';
import { connectedNodeSet } from '../layoutgraph/connected-set.ts';
import { connectedNodes } from '../layoutgraph/node-reachability.ts';

const tl = (node: Node): Point => node.topLeft as Point;

/** A point's coordinate along the axis. */
const alongOf = (p: Point, isHorizontal: boolean): number => (isHorizontal ? p.x : p.y);
/** A point's coordinate across the axis. */
const acrossOf = (p: Point, isHorizontal: boolean): number => (isHorizontal ? p.y : p.x);
/** A node's size along the axis. */
const sizeAlong = (n: Node, isHorizontal: boolean): number => (isHorizontal ? n.width : n.height);
/** A node's size across the axis. */
const sizeAcross = (n: Node, isHorizontal: boolean): number => (isHorizontal ? n.height : n.width);

/** Part of Go's `isBetween`: the node is wholly beside `behind` across the axis, beyond the gap. */
function outsideAcross(node: Node, behind: Node, delta: number, isHorizontal: boolean): boolean {
  const n = acrossOf(tl(node), isHorizontal);
  const b = acrossOf(tl(behind), isHorizontal);
  if (n + sizeAcross(node, isHorizontal) < b - delta) return true;
  return n > b + sizeAcross(behind, isHorizontal) + delta;
}

/** Part of Go's `isBetween`: the node is behind `first`, or ahead of `last`. */
function outsideAlong(node: Node, first: Node, last: Node, isHorizontal: boolean): boolean {
  const n = alongOf(tl(node), isHorizontal);
  if (
    n + sizeAlong(node, isHorizontal) <
    alongOf(tl(first), isHorizontal) + sizeAlong(first, isHorizontal)
  ) {
    return true;
  }
  return n > alongOf(tl(last), isHorizontal);
}

/** Go's `isBetween`. It assumes `ahead` is ahead of `behind` when `forwards`. */
export function isBetween(
  node: Node,
  behind: Node,
  ahead: Node,
  isHorizontal: boolean,
  forwards: boolean
): boolean {
  const delta = deltaTo(behind, node, tl(behind));
  if (outsideAcross(node, behind, delta, isHorizontal)) return false;
  const first = forwards ? behind : ahead;
  const last = forwards ? ahead : behind;
  return !outsideAlong(node, first, last, isHorizontal);
}

/** Whether `n` beats `nearest` in `nearestBetween`. */
function beats(n: Node, nearest: Node, isHorizontal: boolean, forwards: boolean): boolean {
  if (isHorizontal) {
    if (forwards) return tl(n).x < tl(nearest).x;
    return tl(n).x + n.width > tl(nearest).x + nearest.width;
  }
  if (forwards) return tl(n).y < tl(nearest).y;
  return tl(n).y + n.height > tl(nearest).y + nearest.height;
}

/** Go's `nearestBetween`. It assumes `ahead` is ahead of `behind` when `forwards`. */
export function nearestBetween(
  nodes: readonly Node[],
  behind: Node,
  ahead: Node,
  inContainer: Node | undefined,
  isHorizontal: boolean,
  forwards: boolean
): Node | undefined {
  let nearest: Node | undefined;
  for (const n of nodes) {
    if (n === behind || n === ahead) continue;
    if (owningContainer(n) !== inContainer) continue;
    if (!isBetween(n, behind, ahead, isHorizontal, forwards)) continue;
    if (nearest === undefined || beats(n, nearest, isHorizontal, forwards)) nearest = n;
  }
  return nearest;
}

/** The key `nearestBetween` compares. */
function betweenKey(n: Node, isHorizontal: boolean, forwards: boolean): number {
  if (isHorizontal) return forwards ? tl(n).x : tl(n).x + n.width;
  return forwards ? tl(n).y : tl(n).y + n.height;
}

/** Part of Go's `nearestBetween`: `n` is neither end, is in the container and is between. */
function isBetweenCandidate(
  n: Node,
  behind: Node,
  ahead: Node,
  inContainer: Node | undefined,
  axis: { isHorizontal: boolean; forwards: boolean }
): boolean {
  if (n === behind || n === ahead) return false;
  if (owningContainer(n) !== inContainer) return false;
  return isBetween(n, behind, ahead, axis.isHorizontal, axis.forwards);
}

/** Part of Go's `nearestBetween`: forwards keeps the least key, backwards the greatest. */
function keyBeats(key: number, bestKey: number, forwards: boolean): boolean {
  return (forwards && key < bestKey) || (!forwards && key > bestKey);
}

/**
 * Go's `nearestBetweenConnected` (its last two parameters in `along`): `nearestBetween` over
 * `ahead`'s connected nodes. That keeps
 * the first node, in list order, whose key no later node beats; so when exactly one candidate
 * has the best key and no key is NaN the order does not matter, and the unordered set gives
 * the same node. Otherwise the ordered list decides.
 */
export function nearestBetweenConnected(
  ahead: Node,
  excluded: readonly Node[],
  graph: Graph,
  behind: Node,
  inContainer: Node | undefined,
  along: { isHorizontal: boolean; forwards: boolean }
): Node | undefined {
  const { isHorizontal, forwards } = along;
  let best: Node | undefined;
  let bestKey = 0;
  let unique = true;
  for (const n of connectedNodeSet(ahead, excluded, graph)) {
    if (!isBetweenCandidate(n, behind, ahead, inContainer, along)) continue;
    const key = betweenKey(n, isHorizontal, forwards);
    if (Number.isNaN(key)) {
      unique = false;
      break;
    }
    if (best === undefined || keyBeats(key, bestKey, forwards)) {
      best = n;
      bestKey = key;
      unique = true;
    } else if (key === bestKey) {
      unique = false;
    }
  }
  if (unique) return best;
  return nearestBetween(
    connectedNodes(ahead, excluded, graph),
    behind,
    ahead,
    inContainer,
    isHorizontal,
    forwards
  );
}

/** Whether `adj` is ahead of `node`, and beats `nearest`, in `nearestConnectedAhead`. */
function aheadAndNearer(
  node: Node,
  adj: Node,
  nearest: Node | undefined,
  isHorizontal: boolean,
  forwards: boolean
): boolean {
  const a = alongOf(tl(adj), isHorizontal);
  const n = alongOf(tl(node), isHorizontal);
  if (forwards) {
    // If adj's near side is behind node's far side it is not ahead.
    if (a < n + sizeAlong(node, isHorizontal)) return false;
    return nearest === undefined || a < alongOf(tl(nearest), isHorizontal);
  }
  // If adj's far side is ahead of node's near side it is not behind.
  if (a + sizeAlong(adj, isHorizontal) > n) return false;
  return (
    nearest === undefined ||
    a + sizeAlong(adj, isHorizontal) >
      alongOf(tl(nearest), isHorizontal) + sizeAlong(nearest, isHorizontal)
  );
}

/** Go's `nearestConnectedAhead`: the nearest neighbour ahead of `node` along the axis. */
export function nearestConnectedAhead(
  node: Node,
  isHorizontal: boolean,
  forwards: boolean
): Node | undefined {
  let nearest: Node | undefined;
  for (const e of node.edges) {
    const adj = adjacent(node, e);
    if (aheadAndNearer(node, adj, nearest, isHorizontal, forwards)) nearest = adj;
  }
  return nearest;
}
