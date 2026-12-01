// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/hierarchy/brandes_kopf.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/hierarchy/brandes_kopf.go (d2 411e9ce52): the
// alignment nodes of Brandes and Köpf's coordinate assignment: `alignmentNode`,
// `newAlignmentNode`, `createAlignmentNodes`, `leafNodesContext`, `containerPadding`,
// `sortAlignmentNodes` and `medianNeighborsContext`. Only leaves are aligned: a container's
// edges are moved to the child whose rank is closest to the other end.
// cspell:ignore Köpf's

import { Orientation } from '../geo/orientation.ts';
import { GoPanic } from '../go-runtime/panic.ts';
import { containerPadding as graphContainerPadding } from '../layoutgraph/node-fit.ts';
import type { Node, Spacing } from '../layoutgraph/node.ts';
import { CONTAINER_PADDING } from '../layoutgraph/geometry-gaps.ts';
import { uniformSpacing } from '../layoutgraph/hierarchy-access.ts';
import { MAX_ENGINE_WORK_UNITS, WorkGuard } from '../limits/work.ts';
import type { RenderWorkBudget } from '../limits/work.ts';
import { sortSlice } from '../go-sort/index.ts';
import { levelNodes } from './crossing.ts';
import type { ByLevel } from './crossing.ts';
import { graphNodeOf } from './placement-node.ts';
import type { PlacementNode } from './placement-node.ts';

/** Go's `alignmentNode`, which embeds its placement node (`pn` here). */
export interface AlignmentNode {
  pn: PlacementNode;
  prevSibling: AlignmentNode | undefined;
  root: AlignmentNode;
  alignedWith: AlignmentNode;
  sink: AlignmentNode;
  medianNeighbors: AlignmentNode[];
  shift: number;
  x: number;
  blockSize: number;
  rightPad: number;
  leftPad: number;
}

/** Go's `newAlignmentNode`: a block of its own, as wide as its node. */
export function newAlignmentNode(pn: PlacementNode): AlignmentNode {
  const node = {
    pn,
    prevSibling: undefined,
    medianNeighbors: [],
    shift: 0,
    x: 0,
    blockSize: graphNodeOf(pn).width,
    rightPad: 0,
    leftPad: 0,
  } as Omit<AlignmentNode, 'root' | 'alignedWith' | 'sink'> as AlignmentNode;
  node.root = node;
  node.alignedWith = node;
  node.sink = node;
  return node;
}

/** The graph node of an alignment node. */
export function alignmentGraphNode(n: AlignmentNode): Node {
  return graphNodeOf(n.pn);
}

/**
 * Go's `(Placement).createAlignmentNodes`: the leaves of every level, sorted for the sweep in
 * `vertical` and `horizontal`, each with its median neighbours and the sibling before it.
 */
export function createAlignmentNodes(
  byLevel: ByLevel,
  vertical: Orientation,
  horizontal: Orientation,
  compactSpacing: boolean,
  renderBudget?: RenderWorkBudget
): AlignmentNode[] {
  const guard = new WorkGuard('CreateAlignmentNodes', MAX_ENGINE_WORK_UNITS, renderBudget);
  const placementToAlignment = new Map<PlacementNode, AlignmentNode>();
  const nodes: AlignmentNode[] = [];
  for (let l = 0; l < byLevel.size; l++) {
    guard.step();
    for (const node of leafNodesContext(levelNodes(byLevel, l), !compactSpacing, guard)) {
      guard.step();
      nodes.push(node);
      placementToAlignment.set(node.pn, node);
    }
  }
  sortAlignmentNodes(nodes, vertical, horizontal);
  const right = horizontal === Orientation.Right;
  let previous: AlignmentNode | undefined;
  for (const node of nodes) {
    guard.step();
    if (previous !== undefined && node.pn.level !== previous.pn.level) previous = undefined;
    node.medianNeighbors = medianNeighborsContext(
      node,
      vertical,
      horizontal,
      placementToAlignment,
      guard
    );
    node.prevSibling = previous;
    node.x = right ? Infinity : -Infinity;
    node.shift = right ? -Infinity : Infinity;
    previous = node;
  }
  return nodes;
}

/** Go's `pickChildForEdge` closure: the leaf whose rank is closest to the edge's other end. */
function pickChildForEdge(
  edgeEndpoint: PlacementNode,
  possible: readonly AlignmentNode[],
  guard: WorkGuard
): AlignmentNode {
  let best = possible[0] as AlignmentNode;
  let minDiff = Math.abs(edgeEndpoint.rank - best.pn.rank);
  for (const candidate of possible) {
    guard.step();
    const diff = Math.abs(edgeEndpoint.rank - candidate.pn.rank);
    if (diff < minDiff) {
      minDiff = diff;
      best = candidate;
    }
  }
  return best;
}

/** Moves a container's edges to the leaves among its descendants. */
function rewireContainerEdges(
  node: PlacementNode,
  descendants: readonly AlignmentNode[],
  guard: WorkGuard
): void {
  for (const above of node.aboves) {
    guard.step();
    node.aboves.delete(above);
    above.belows.delete(node);
    const bestChild = pickChildForEdge(above, descendants, guard);
    above.belows.add(bestChild.pn);
    bestChild.pn.aboves.add(above);
  }
  for (const below of node.belows) {
    guard.step();
    node.belows.delete(below);
    below.aboves.delete(node);
    const bestChild = pickChildForEdge(below, descendants, guard);
    below.aboves.add(bestChild.pn);
    bestChild.pn.belows.add(below);
  }
}

/**
 * Go's `leafNodesContext`: the leaves of `nodes`, containers replaced by their leaves. With
 * `padOutside`, the first leaf takes its container's left padding and the last its right.
 */
export function leafNodesContext(
  nodes: readonly PlacementNode[],
  padOutside: boolean,
  guard: WorkGuard
): AlignmentNode[] {
  const leaves: AlignmentNode[] = [];
  for (const node of nodes) {
    guard.step();
    if (!node.isContainer) {
      leaves.push(newAlignmentNode(node));
      continue;
    }
    const descendants = leafNodesContext(node.children, true, guard);
    rewireContainerEdges(node, descendants, guard);
    leaves.push(...descendants);
  }
  if (!padOutside || leaves.length === 0) return leaves;
  const leftNode = leaves[0] as AlignmentNode;
  const rightNode = leaves[leaves.length - 1] as AlignmentNode;
  leftNode.leftPad += placementContainerPadding(leftNode.pn).left;
  rightNode.rightPad += placementContainerPadding(rightNode.pn).right;
  return leaves;
}

/** Go's `(*placementNode).containerPadding`: a dummy gets the plain padding. */
export function placementContainerPadding(pn: PlacementNode | undefined): Spacing {
  if (pn === undefined || pn.isDummy) return uniformSpacing(CONTAINER_PADDING);
  const graphNode = graphNodeOf(pn);
  const container = pn.container?.graphNode;
  if (graphNode.graph === undefined) throw new GoPanic('TALA placement node has no graph');
  return graphContainerPadding(graphNode.graph, container, true);
}

/** Go's `sortAlignmentNodes`: levels top down or bottom up, ranks left or right first. */
export function sortAlignmentNodes(
  nodes: AlignmentNode[],
  vertical: Orientation,
  horizontal: Orientation
): void {
  const down = vertical === Orientation.Top;
  const leftFirst = horizontal === Orientation.Left;
  if (!down && vertical !== Orientation.Bottom) return;
  if (!leftFirst && horizontal !== Orientation.Right) return;
  sortSlice(nodes, (a, b) => {
    if (a.pn.level === b.pn.level) return leftFirst ? a.pn.rank < b.pn.rank : b.pn.rank < a.pn.rank;
    return down ? a.pn.level < b.pn.level : b.pn.level < a.pn.level;
  });
}

/**
 * Go's `medianNeighborsContext`: the median neighbour on the level before in the sweep, or both
 * medians of an even count, the one on the sweep's side first.
 */
export function medianNeighborsContext(
  n: AlignmentNode,
  vertical: Orientation,
  horizontal: Orientation,
  placementToAlignment: ReadonlyMap<PlacementNode, AlignmentNode>,
  guard: WorkGuard
): AlignmentNode[] {
  const neighbors: AlignmentNode[] = [];
  const top = vertical === Orientation.Top;
  const candidates = top ? n.pn.aboves : n.pn.belows;
  const wantLevel = top ? n.pn.level - 1 : n.pn.level + 1;
  for (const neighbor of candidates) {
    guard.step();
    if (neighbor.level === wantLevel) {
      neighbors.push(placementToAlignment.get(neighbor) as AlignmentNode);
    }
  }
  if (neighbors.length === 0) return neighbors;
  sortSlice(neighbors, (a, b) => a.pn.rank < b.pn.rank);
  const mid = (neighbors.length + 1) / 2.0;
  if (neighbors.length % 2 === 1) return [neighbors[Math.trunc(mid) - 1] as AlignmentNode];
  let leftMedian = Math.floor(mid) - 1;
  let rightMedian = Math.ceil(mid) - 1;
  if (horizontal === Orientation.Right) [leftMedian, rightMedian] = [rightMedian, leftMedian];
  return [neighbors[leftMedian] as AlignmentNode, neighbors[rightMedian] as AlignmentNode];
}
