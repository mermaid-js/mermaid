// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/hierarchy/placement.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/hierarchy/placement.go and discovery.go
// (d2 411e9ce52): the spacing constants, `placementNode` with `newPlacementNode`, `degree`,
// `findNonDummyNode` and `connect` (`DebugID` is for Go's logs), and the structural-edge tests
// `isHierarchyStructuralEdge` and `countHierarchyStructuralEdges`.
// cspell:ignore Chainning

import { GoPanic } from '../go-runtime/panic.ts';
import { isLoop } from '../layoutgraph/edge.ts';
import type { Edge } from '../layoutgraph/edge.ts';
import type { Node } from '../layoutgraph/node.ts';

/** Go's `crossingSpacing`: the room one crossing between two ranks takes. */
export const CROSSING_SPACING = 50.0;
/** Go's `parentSpacing`: the most room crossings take between two ranks. */
export const PARENT_SPACING = 300.0;
/** Go's `siblingDummySpacing`. */
export const SIBLING_DUMMY_SPACING = 50.0;
/** Go's `siblingSpacing`: the gap between two nodes of one rank. */
export const SIBLING_SPACING = 60.0;

/**
 * Go's `isHierarchyStructuralEdge`: a self-loop says nothing about levels, so the ranker and
 * every count of hierarchy edges leave it out.
 */
export function isHierarchyStructuralEdge(edge: Edge): boolean {
  return !isLoop(edge);
}

/** Go's `countHierarchyStructuralEdges`. */
export function countHierarchyStructuralEdges(node: Node): number {
  let count = 0;
  for (const edge of node.edges) if (isHierarchyStructuralEdge(edge)) count++;
  return count;
}

/**
 * Go's `placementNode`: a node of one rank while the hierarchy is ordered and aligned. A table
 * gets one dummy child per column (`graphNode` unset), and a long edge a chain of dummies.
 * `aboves` and `belows` are Go's sets; a JavaScript set iterates in insertion order, one of the
 * orders Go's map allows, and TALA sorts wherever the order would change the result.
 */
export interface PlacementNode {
  /** Unset for a table column. */
  graphNode: Node | undefined;
  level: number;
  /** The index in its level, left to right, of the level flattened with its descendants. */
  rank: number;
  aboves: Set<PlacementNode>;
  belows: Set<PlacementNode>;
  container: PlacementNode | undefined;
  children: PlacementNode[];
  /** Whether the children are reordered too; not for a table's columns. */
  optimizeChildrenCrossings: boolean;
  /** A dummy in the chain that breaks a long edge. */
  isChainningConnection: boolean;
  /** A table has children but is not a container. */
  isContainer: boolean;
  isDummy: boolean;
}

/** Go's `newPlacementNode`. */
export function newPlacementNode(level: number, node: Node | undefined): PlacementNode {
  return {
    graphNode: node,
    level,
    rank: 0,
    aboves: new Set(),
    belows: new Set(),
    container: undefined,
    children: [],
    optimizeChildrenCrossings: true,
    isChainningConnection: false,
    isContainer: false,
    isDummy: false,
  };
}

/** The node of a placement node that is not a table column. */
export function graphNodeOf(pn: PlacementNode): Node {
  if (pn.graphNode === undefined) throw new GoPanic('TALA placement node has no graph node');
  return pn.graphNode;
}

/** Go's `(*placementNode).degree`: a dummy has two edges. */
export function degree(pn: PlacementNode): number {
  if (pn.isDummy) return 2;
  return countHierarchyStructuralEdges(graphNodeOf(pn));
}

function firstNeighbor(pn: PlacementNode, above: boolean): PlacementNode | undefined {
  const nodes = above ? pn.aboves : pn.belows;
  for (const connected of nodes) return connected;
  return undefined;
}

/** Go's `(*placementNode).findNonDummyNode`: the real node at the end of a dummy chain. */
export function findNonDummyNode(pn: PlacementNode, above: boolean): PlacementNode {
  let n = pn;
  while (n.isDummy && n.isChainningConnection) {
    n = firstNeighbor(n, above) as PlacementNode;
  }
  return n;
}

/** Go's `(*placementNode).connect`: joins two nodes of different levels, the lower one below. */
export function connectPlacementNode(node: PlacementNode, other: PlacementNode): void {
  if (other.level === node.level) return;
  const [below, above] = other.level > node.level ? [other, node] : [node, other];
  below.aboves.add(above);
  above.belows.add(below);
}
