// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/hierarchy/placement.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/hierarchy/placement.go (d2 411e9ce52): the
// geometry of hierarchy placement: `placeNodesByLevel`, `placeDescendants`,
// `minimumDistanceToNextLevel`, `isSource`, `isSink`, `iterContainersBFS`, `transpose` and
// `mirrorRankBlocks`.

import { round } from '../go-math/index.ts';
import { Orientation } from '../geo/orientation.ts';
import { newPoint } from '../geo/point.ts';
import { GoPanic } from '../go-runtime/panic.ts';
import { transposed } from '../label/transposed.ts';
import { hasSourceArrow, hasTargetArrow } from '../layoutgraph/edge-arrows.ts';
import { CONNECTED_NODE_GAP, MIN_PORT_CLEARANCE } from '../layoutgraph/geometry-policy.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { nodesCenter } from '../layoutgraph/node-fit-placement.ts';
import {
  containerPadding,
  fitToBoundingBox,
  insidePlacement,
  labelledNodesBoundingBox,
} from '../layoutgraph/node-fit.ts';
import { adjacent, center } from '../layoutgraph/node-geometry.ts';
import { moveNodeWithChildren, translate } from '../layoutgraph/node-overlap.ts';
import { hierarchyLevel, mirrorNode, transposeNode } from '../layoutgraph/node-routing.ts';
import type { Node } from '../layoutgraph/node.ts';
import {
  countCrossings,
  crossLevelSegments,
  iterAllDescendants,
  levelNodes,
  newCrossingScratch,
} from './crossing.ts';
import type { ByLevel } from './crossing.ts';
import {
  CROSSING_SPACING,
  graphNodeOf,
  isHierarchyStructuralEdge,
  PARENT_SPACING,
  SIBLING_SPACING,
} from './placement-node.ts';
import type { PlacementNode } from './placement-node.ts';

/** What of Go's `Placement` the geometry reads. */
export interface PlacementSpacing {
  compactSpacing: boolean;
}

/**
 * Go's `(Placement).placeNodesByLevel`: each level in a row, left to right in rank order, rows
 * top down with room for the crossings and labels between them; each row centred on its
 * middle line.
 */
export function placeNodesByLevel(
  p: PlacementSpacing,
  g: Graph,
  byLevel: ByLevel,
  isHorizontal: boolean
): void {
  let yOffset = 0.0;
  for (let i = 0; i < byLevel.size; i++) {
    const row = levelNodes(byLevel, i);
    const nodes: Node[] = [];
    let levelHeight = 0.0;
    let xOffset = 0.0;
    for (const pn of row) {
      const node = graphNodeOf(pn);
      nodes.push(node);
      node.topLeft = newPoint(xOffset, yOffset);
      if (!pn.isDummy) {
        placeDescendants(g, pn);
        levelHeight = Math.max(levelHeight, node.height);
        xOffset += Math.ceil(node.width) + SIBLING_SPACING;
      } else {
        xOffset += SIBLING_SPACING;
      }
    }
    const distanceToNextLevel = minimumDistanceToNextLevel(p, row, isHorizontal);
    yOffset += Math.ceil(levelHeight + distanceToNextLevel + 2 * MIN_PORT_CLEARANCE);
    // Centre the row.
    const middle = nodesCenter(nodes);
    middle.y = Math.ceil(middle.y);
    for (const node of nodes) {
      translate(node, 0, Math.ceil(middle.y - center(node).y));
    }
  }
}

/** Go's `placeDescendants`: a container's children in a row inside its padding, recursively. */
export function placeDescendants(g: Graph, root: PlacementNode): void {
  if (!root.isContainer) return;
  const node = graphNodeOf(root);
  const padding = containerPadding(g, node, true);
  const tl = insidePlacement(node, 1, 1, padding);
  let x = tl.x;
  for (const child of root.children) {
    const childNode = graphNodeOf(child);
    childNode.topLeft = newPoint(x, tl.y);
    placeDescendants(g, child);
    x += Math.ceil(childNode.width) + SIBLING_SPACING;
  }
  const bounds = labelledNodesBoundingBox(g.containers.get(node) ?? [], true);
  if (bounds === undefined) throw new GoPanic('TALA hierarchy container has an unplaced child');
  fitToBoundingBox(node, bounds, padding);
}

/** The edges from a level's nodes to the next level: how many, and the largest label across. */
function nextLevelEdges(
  p: PlacementSpacing,
  levelNodesList: readonly PlacementNode[],
  isHorizontal: boolean
): { count: number; maxLabelSize: number } {
  let count = 0;
  let maxLabelSize = 0;
  iterAllDescendants(levelNodesList, (pn) => {
    if (pn.isDummy) return;
    const node = graphNodeOf(pn);
    for (const edge of node.edges) {
      if (edge.label === undefined && !p.compactSpacing) continue;
      const other = adjacent(node, edge);
      if (other.hierarchy === undefined || hierarchyLevel(other) !== pn.level + 1) continue;
      count++;
      if (edge.label === undefined) continue;
      const size = isHorizontal ? edge.label.width : edge.label.height;
      maxLabelSize = Math.max(maxLabelSize, size);
    }
  });
  return { count, maxLabelSize };
}

/**
 * Go's `(Placement).minimumDistanceToNextLevel`: room for the crossings below a level (at most
 * `PARENT_SPACING`) and for its tallest label; compact spacing gives a lone unlabelled edge the
 * connected-node gap.
 */
export function minimumDistanceToNextLevel(
  p: PlacementSpacing,
  levelNodesList: readonly PlacementNode[],
  isHorizontal: boolean
): number {
  const segments = crossLevelSegments(levelNodesList, false, true);
  const crossings = countCrossings(newCrossingScratch(), segments);
  const crossingsDistance = crossings * CROSSING_SPACING;
  const { count, maxLabelSize } = nextLevelEdges(p, levelNodesList, isHorizontal);
  // Parallel edges share a crossing segment but still need lanes of their own.
  if (p.compactSpacing && segments.length === 1 && count === 1 && maxLabelSize === 0) {
    return CONNECTED_NODE_GAP - 2 * MIN_PORT_CLEARANCE;
  }
  // Routes can share room at crossings; a label needs its whole extent.
  return round(
    Math.max(Math.min(crossingsDistance, PARENT_SPACING), maxLabelSize + CROSSING_SPACING)
  );
}

/** Every structural edge of `n` is directed, away from `n` (`away`) or towards it. */
function allDirected(n: Node, away: boolean): boolean {
  for (const e of n.edges) {
    if (!isHierarchyStructuralEdge(e)) continue;
    const source = hasSourceArrow(e);
    const target = hasTargetArrow(e);
    if (source === target) return false;
    // The arrow points at `n` (a source) or away from it (a sink).
    const atN = (source && e.from === n) || (target && e.to === n);
    if (away === atN) return false;
  }
  return true;
}

/** Go's `isSource`: every structural edge is directed away from `n`. */
export function isSource(n: Node): boolean {
  return allDirected(n, true);
}

/** Go's `isSink`: every structural edge is directed towards `n`. */
export function isSink(n: Node): boolean {
  return allDirected(n, false);
}

/** Go's `iterContainersBFS`: the graph's nodes and their descendants, breadth first. */
export function iterContainersBFS(g: Graph, apply: (n: Node) => void): void {
  const queue = [...g.nodes];
  for (const curr of queue) {
    if (curr.isContainer) queue.push(...(g.containers.get(curr) ?? []));
    apply(curr);
  }
}

/**
 * Go's `transpose`: swaps the axes of every node and descendant, with the sizes containers are
 * fitted to and the positions of labels and icons.
 */
export function transposeHierarchy(g: Graph): void {
  iterContainersBFS(g, (n) => {
    transposeNode(n);
    [n.desiredWidth, n.desiredHeight] = [n.desiredHeight, n.desiredWidth];
    if (n.label !== undefined) {
      [n.label.width, n.label.height] = [n.label.height, n.label.width];
      n.label.position = transposed(n.label.position);
    }
    if (n.icon !== undefined) n.icon.position = transposed(n.icon.position);
  });
}

/**
 * Go's `mirrorRankBlocks`: reverses the order of the ranks, each block moving with its
 * contents; labels and icons keep their sides.
 */
export function mirrorRankBlocks(g: Graph, direction: Orientation): void {
  for (const block of g.nodes) {
    const topLeft = block.topLeft;
    if (topLeft === undefined) throw new GoPanic('TALA hierarchy block is not placed');
    const before = { x: topLeft.x, y: topLeft.y };
    mirrorNode(block, direction === Orientation.Left, direction === Orientation.Top);
    const after = block.topLeft as typeof topLeft;
    const dx = after.x - before.x;
    const dy = after.y - before.y;
    for (const child of g.containers.get(block) ?? []) moveNodeWithChildren(child, dx, dy);
  }
}
