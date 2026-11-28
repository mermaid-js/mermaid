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

/** Go's `isBetween`. It assumes `ahead` is ahead of `behind` when `forwards`. */
export function isBetween(
  node: Node,
  behind: Node,
  ahead: Node,
  isHorizontal: boolean,
  forwards: boolean
): boolean {
  const delta = deltaTo(behind, node, tl(behind));
  let first = behind;
  let last = ahead;
  if (isHorizontal) {
    // The node is wholly above or below `behind`, beyond the gap.
    if (tl(node).y + node.height < tl(first).y - delta) return false;
    if (tl(node).y > tl(first).y + first.height + delta) return false;
    if (!forwards) [first, last] = [last, first];
    // The node is behind `behind`, or ahead of `ahead`.
    if (tl(node).x + node.width < tl(first).x + first.width) return false;
    if (tl(node).x > tl(last).x) return false;
  } else {
    if (tl(node).x + node.width < tl(first).x - delta) return false;
    if (tl(node).x > tl(first).x + first.width + delta) return false;
    if (!forwards) [first, last] = [last, first];
    if (tl(node).y + node.height < tl(first).y + first.height) return false;
    if (tl(node).y > tl(last).y) return false;
  }
  return true;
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
    if (n === behind || n === ahead) continue;
    if (owningContainer(n) !== inContainer) continue;
    if (!isBetween(n, behind, ahead, isHorizontal, forwards)) continue;
    const key = betweenKey(n, isHorizontal, forwards);
    if (Number.isNaN(key)) {
      unique = false;
      break;
    }
    // Forwards keeps the least key, backwards the greatest.
    if (best === undefined || (forwards && key < bestKey) || (!forwards && key > bestKey)) {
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
  if (isHorizontal) {
    if (forwards) {
      // If adj's left is behind node's right it is not ahead.
      if (tl(adj).x < tl(node).x + node.width) return false;
      return nearest === undefined || tl(adj).x < tl(nearest).x;
    }
    // If adj's right is ahead of node's left it is not behind.
    if (tl(adj).x + adj.width > tl(node).x) return false;
    return nearest === undefined || tl(adj).x + adj.width > tl(nearest).x + nearest.width;
  }
  if (forwards) {
    if (tl(adj).y < tl(node).y + node.height) return false;
    return nearest === undefined || tl(adj).y < tl(nearest).y;
  }
  if (tl(adj).y + adj.height > tl(node).y) return false;
  return nearest === undefined || tl(adj).y + adj.height > tl(nearest).y + nearest.height;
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
