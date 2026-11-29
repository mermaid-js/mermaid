// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/hierarchy/placement.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/hierarchy/placement.go (d2 411e9ce52): the
// layered model of one hierarchy: `createPlacementNodes`, `connectPlacementNodes`,
// `breakLongConnections`, `groupPlacementNodesByLevel` and `removeTableColumnNodes`.
// cspell:ignore Chainning

import type { GoRand } from '../go-rand/index.ts';
import { isBetweenTableColumns } from '../layoutgraph/edge-arrows.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { entityId } from '../layoutgraph/id.ts';
import { isTable } from '../layoutgraph/node-geometry.ts';
import { hierarchyLevel } from '../layoutgraph/node-routing.ts';
import { newNode } from '../layoutgraph/node.ts';
import type { Node } from '../layoutgraph/node.ts';
import { compareNumbers } from '../go-sort/index.ts';
import { sortStableFunc } from '../xsort/index.ts';
import type { ByLevel } from './crossing.ts';
import { connectPlacementNode, findNonDummyNode, newPlacementNode } from './placement-node.ts';
import type { PlacementNode } from './placement-node.ts';

function tableColumns(pn: PlacementNode, node: Node): void {
  const count = node.shape.numColumns;
  pn.children = [];
  pn.optimizeChildrenCrossings = false;
  pn.isContainer = false;
  for (let i = 0; i < count; i++) {
    const column = newPlacementNode(pn.level, undefined);
    column.container = pn;
    column.isDummy = true;
    pn.children.push(column);
  }
}

/**
 * Go's `createPlacementNodes`: a placement node for each node and, recursively, its children
 * (a table's columns as dummies). With `random`, each list is shuffled, children first, which
 * is what the hierarchy's random stream is drawn for.
 */
export function createPlacementNodes(
  g: Graph,
  nodes: readonly Node[],
  random: GoRand | undefined
): PlacementNode[] {
  const placementNodes: PlacementNode[] = [];
  for (const node of nodes) {
    const pn = newPlacementNode(hierarchyLevel(node), node);
    placementNodes.push(pn);
    if (isTable(node)) {
      tableColumns(pn, node);
      continue;
    }
    pn.optimizeChildrenCrossings = true;
    pn.children = [];
    for (const child of createPlacementNodes(g, g.containers.get(node) ?? [], random)) {
      if (child.container === undefined) {
        child.container = pn;
        pn.children.push(child);
      }
    }
    pn.isContainer = pn.children.length > 0;
  }
  random?.shuffle(placementNodes.length, (i, j) => {
    const t = placementNodes[i] as PlacementNode;
    placementNodes[i] = placementNodes[j] as PlacementNode;
    placementNodes[j] = t;
  });
  return placementNodes;
}

/** Go's `connectPlacementNodes`: each edge joins its ends' placement nodes, and their columns. */
export function connectPlacementNodes(g: Graph, nodes: readonly PlacementNode[]): void {
  const nodeToPlacementNode = new Map<Node | undefined, PlacementNode>();
  const queue = [...nodes];
  for (const pn of queue) {
    nodeToPlacementNode.set(pn.graphNode, pn);
    queue.push(...pn.children);
  }
  for (const edge of g.edges) {
    const from = nodeToPlacementNode.get(edge.from) as PlacementNode;
    const to = nodeToPlacementNode.get(edge.to) as PlacementNode;
    connectPlacementNode(to, from);
    if (isBetweenTableColumns(edge)) {
      const fromColumn = from.children[edge.fromTableColumnIndex as number] as PlacementNode;
      const toColumn = to.children[edge.toTableColumnIndex as number] as PlacementNode;
      connectPlacementNode(toColumn, fromColumn);
    }
  }
}

function appendToLevel(byLevel: ByLevel, level: number, pn: PlacementNode): void {
  const list = byLevel.get(level);
  if (list === undefined) byLevel.set(level, [pn]);
  else list.push(pn);
}

/** The edges of `pn` that skip a level, by the rank, then the level, of their lower end. */
function longBelows(pn: PlacementNode): PlacementNode[] {
  const belows: PlacementNode[] = [];
  for (const below of pn.belows) if (below.level - pn.level > 1) belows.push(below);
  sortStableFunc(belows, (a, b) => {
    const byRank = compareNumbers(a.rank, b.rank);
    if (byRank !== 0) return byRank;
    return compareNumbers(a.level, b.level);
  });
  return belows;
}

/**
 * Go's `breakLongConnections`: an edge that spans more than one level becomes a chain of
 * dummies, one on each level between, so that every edge joins adjacent levels. Dummies get
 * the ids -1, -2, … in the order one call makes them; as in Go, the call for a node's children
 * counts from -1 again.
 */
export function breakLongConnections(
  nodes: readonly PlacementNode[],
  byLevel: ByLevel
): PlacementNode[] {
  const dummies: PlacementNode[] = [];
  for (const pn of nodes) {
    for (const below of longBelows(pn)) {
      pn.belows.delete(below);
      below.aboves.delete(pn);
      let above = pn;
      for (let level = pn.level + 1; level < below.level; level++) {
        const dummy = newPlacementNode(level, newNode(entityId(-(dummies.length + 1)), 1, 1));
        dummy.isChainningConnection = true;
        dummy.isDummy = true;
        dummy.rank = byLevel.get(level)?.length ?? 0;
        connectPlacementNode(dummy, above);
        dummies.push(dummy);
        appendToLevel(byLevel, level, dummy);
        above = dummy;
      }
      connectPlacementNode(below, above);
    }
    dummies.push(...breakLongConnections(pn.children, byLevel));
  }
  return dummies;
}

/** Go's `groupPlacementNodesByLevel`. */
export function groupPlacementNodesByLevel(nodes: readonly PlacementNode[]): ByLevel {
  const byLevel: ByLevel = new Map();
  for (const pn of nodes) appendToLevel(byLevel, pn.level, pn);
  return byLevel;
}

/** A table column, or a dummy chain between two table columns. */
function isColumnDummy(node: PlacementNode): boolean {
  if (!node.isDummy) return false;
  if (node.graphNode === undefined) return true;
  if (!node.isChainningConnection) return false;
  const above = findNonDummyNode(node, true);
  const below = findNonDummyNode(node, false);
  return above.graphNode === undefined || below.graphNode === undefined;
}

/** Go's `removeTableColumnNodes`: drops the table columns and the chains between them. */
export function removeTableColumnNodes(nodes: readonly PlacementNode[]): PlacementNode[] {
  const newNodes: PlacementNode[] = [];
  for (const node of nodes) {
    if (isColumnDummy(node)) continue;
    newNodes.push(node);
    node.children = removeTableColumnNodes(node.children);
  }
  return newNodes;
}
