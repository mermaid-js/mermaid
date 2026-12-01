// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/layoutgraph/node.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/layoutgraph/node.go, graph.go,
// hierarchy_access.go and placement_access.go (d2 411e9ce52): what node placement asks of a
// node set's bounds and a container's fit, beyond node-fit.ts (#1488). From node.go:
// `fitNodeToGraph` (exported as `FitToGraph`), `CanContain`, `Nodes.center`,
// `Nodes.centerWithWorkGuard`, `Nodes.boundsWithWorkGuard`, `Nodes.unroundedBounds`,
// `Nodes.unroundedFixedBounds`, `Nodes.setGraphReference` and `Nodes.adjacentCount` (exported
// as `NumAdjacent`); from graph.go: `fixedNodes` and `hasFixedNode` of a node set and of a
// graph. Go's `pad` is labeling's alone (#1478) and is not used here; `Nodes.bounds` and
// `Nodes.fixedBounds` (`FixedBoundingBox`) are node-fit.ts's `labelledNodesBoundingBox` and
// `fixedBounds`.

import { GoPanic } from '../go-runtime/panic.ts';
import { isOutside } from '../label/geometry.ts';
import { KIND_TYPES } from '../nodeshape/shape.ts';
import type { WorkGuard } from '../limits/work.ts';
import type { Graph } from './graph.ts';
import { appendDescendantNodesGuarded } from './graph-walk.ts';
import {
  expandForLabels,
  fitToBoundingBox,
  fixedBounds,
  labelledBoundingBoxValues,
  labelledNodesBoundingBox,
  nodesFixedOrigin,
} from './node-fit.ts';
import type { Bounds } from './node-fit.ts';
import type { Node, Spacing } from './node.ts';
import { UNBOUNDED_WORK } from './work.ts';
import type { Point } from '../geo/point.ts';

const NOT_CONTAINERS: ReadonlySet<number> = new Set(
  (['Image', 'Code', 'Table', 'Class', 'Text'] as const).map((type) => KIND_TYPES.indexOf(type))
);

/**
 * Go's `(*Node).fitNodeToGraph` (`FitToGraph`): sizes `node` to hold `g`'s nodes, their fixed
 * origin and labels with `padding`. Every node of `g` is placed, or Go dereferences nil.
 */
export function fitToGraph(node: Node, g: Graph, padding: Spacing): void {
  const bounds = fixedBounds(g.nodes);
  if (bounds === undefined) throw new GoPanic('TALA FitToGraph found an unplaced node');
  expandForLabels(node, bounds);
  fitToBoundingBox(node, bounds, padding);
}

/** Go's `(Node).CanContain`: the shape can hold children. */
export function canContain(n: Node): boolean {
  return !NOT_CONTAINERS.has(n.shape.kind);
}

/**
 * Go's `Nodes.unroundedFixedBounds`: `fixedBounds` without rounding the nodes' far corners.
 * `undefined` when a node is not placed.
 */
export function unroundedFixedBounds(nodes: readonly Node[]): Bounds | undefined {
  const bounds = labelledNodesBoundingBox(nodes, false);
  if (bounds === undefined) return undefined;
  const origin = nodesFixedOrigin(nodes);
  return origin === undefined ? bounds : { tl: origin, br: bounds.br };
}

/** Go's `Nodes.unroundedBounds`. */
export function nodesUnroundedBounds(nodes: readonly Node[]): Bounds | undefined {
  return labelledNodesBoundingBox(nodes, false);
}

/** The middle of `bounds`. Go dereferences the nil bounds of an unplaced node; the port throws. */
function centreOfBounds(bounds: Bounds | undefined): Point {
  if (bounds === undefined) throw new GoPanic('TALA Center found an unplaced node');
  const { tl, br } = bounds;
  return { x: tl.x + (br.x - tl.x) / 2, y: tl.y + (br.y - tl.y) / 2 };
}

/** Go's `Nodes.center` (`Center`): the centre of the rounded bounds. Every node is placed. */
export function nodesCenter(nodes: readonly Node[]): Point {
  const bounds = labelledNodesBoundingBox(nodes, true);
  return centreOfBounds(bounds);
}

/**
 * Go's `Nodes.boundsWithWorkGuard` (`BoundingBoxWithWorkGuard`): `labelledNodesBoundingBox`
 * with rounding, one unit per node and two per peer for an outside label. `undefined` when a
 * node is not placed.
 */
export function nodesBoundingBoxWithWorkGuard(
  nodes: readonly Node[],
  guard: WorkGuard
): Bounds | undefined {
  if (nodes.length === 0) {
    return { tl: { x: -Infinity, y: -Infinity }, br: { x: Infinity, y: Infinity } };
  }
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const node of nodes) {
    guard.step();
    if (node.topLeft === undefined) return undefined;
    // An outside label can scan the whole peer set along each axis.
    if (node.label !== undefined && isOutside(node.label.position)) guard.add(2 * nodes.length);
    const { tl, br } = labelledBoundingBoxValues(node, nodes, true);
    minX = Math.min(minX, tl.x);
    minY = Math.min(minY, tl.y);
    maxX = Math.max(maxX, br.x);
    maxY = Math.max(maxY, br.y);
  }
  return { tl: { x: minX, y: minY }, br: { x: maxX, y: maxY } };
}

/**
 * Go's `Nodes.centerWithWorkGuard` (`CenterWithWorkGuard`). Go dereferences the nil bounds of
 * an unplaced node; the port throws.
 */
export function nodesCenterWithWorkGuard(nodes: readonly Node[], guard: WorkGuard): Point {
  const bounds = nodesBoundingBoxWithWorkGuard(nodes, guard);
  return centreOfBounds(bounds);
}

/**
 * Go's `Nodes.setGraphReference` (`SetGraphReference`): gives each node and its descendants,
 * cluster members included, the graph `g`.
 */
export function setGraphReference(nodes: readonly Node[], g: Graph): void {
  for (const n of nodes) {
    n.graph = g;
    for (const child of appendDescendantNodesGuarded(g, [], n, true, UNBOUNDED_WORK)) {
      child.graph = g;
    }
  }
}

/** Go's `Nodes.adjacentCount` (`NumAdjacent`): the edge ends of the set. */
export function numAdjacent(nodes: readonly Node[]): number {
  let sum = 0;
  for (const n of nodes) sum += n.edges.length;
  return sum;
}

/** Go's `Nodes.fixedNodes` (`FixedNodes`): the pinned nodes; `undefined` for none (Go's nil). */
export function nodesFixedNodes(nodes: readonly Node[]): Node[] | undefined {
  let fixed: Node[] | undefined;
  for (const n of nodes) {
    if (n.fixedTopLeft !== undefined) (fixed ??= []).push(n);
  }
  return fixed;
}

/** Go's `(*Graph).fixedNodes` (`FixedNodes`). */
export function graphFixedNodes(g: Graph): Node[] | undefined {
  return nodesFixedNodes(g.nodes);
}

/** Go's `Nodes.hasFixedNode` (`HasFixedNode`). */
export function nodesHasFixedNode(nodes: readonly Node[]): boolean {
  return nodes.some((n) => n.fixedTopLeft !== undefined);
}

/** Go's `(*Graph).hasFixedNode` (`HasFixedNode`). */
export function graphHasFixedNode(g: Graph): boolean {
  return nodesHasFixedNode(g.nodes);
}
