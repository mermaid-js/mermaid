// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/placement/metrics.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/placement/metrics.go (d2 411e9ce52):
// `occupied`, `median`, `medianToNeighbors` and `adjacents`; `withinMaxSize` and
// `intersectsOtherNode` (#1472).

import type { Point } from '../geo/point.ts';
import { GoPanic } from '../go-runtime/panic.ts';
import { isActiveCluster } from '../layoutgraph/cluster.ts';
import type { EdgeAbduction } from '../layoutgraph/cluster.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { compareEntityIds } from '../layoutgraph/id.ts';
import { boundingBox } from '../layoutgraph/bounds.ts';
import { adjacent, center, isDescendantOf, passesThrough } from '../layoutgraph/node-geometry.ts';
import { MAX_GRAPH_SIZE } from '../limits/work.ts';
import { sentinelNode } from '../layoutgraph/node-routing.ts';
import { orderedNears } from '../layoutgraph/node.ts';
import type { Node } from '../layoutgraph/node.ts';
import { isActiveSequence } from '../layoutgraph/sequence.ts';
import type { Tree } from '../layoutgraph/tree.ts';
import { sortSlice } from '../go-sort/sort.ts';
import { borrowEdgeAbductionBools, returnEdgeAbductionBools } from './edge-abduction-scratch.ts';
import { graphOf, placedTopLeft } from '../layoutgraph/node-deref.ts';

/** Go's `occupied`: the node whose top-left is `point`, if any. */
export function occupied(graph: Graph, point: Point | undefined): Node | undefined {
  for (const node of graph.nodes) {
    const topLeft = node.topLeft;
    if (
      topLeft !== undefined &&
      point !== undefined &&
      topLeft.x === point.x &&
      topLeft.y === point.y
    ) {
      return node;
    }
  }
  return undefined;
}

function axisOrder(nodes: readonly Node[], includeSizes: boolean, isX: boolean): Node[] {
  const ordered = [...nodes];
  const value = (node: Node): number => {
    const topLeft = placedTopLeft(node);
    if (isX) return includeSizes ? topLeft.x + node.width / 2 : topLeft.x;
    return includeSizes ? topLeft.y + node.height / 2 : topLeft.y;
  };
  sortSlice(ordered, (left, right) => {
    const leftValue = value(left);
    const rightValue = value(right);
    if (leftValue === rightValue) return compareEntityIds(left.id, right.id) < 0;
    return leftValue < rightValue;
  });
  return ordered;
}

/**
 * Go's `median`: the median top-left of `nodes` on each axis (their centres in cells when
 * `includeSizes`). Go panics on an empty list; this throws.
 */
export function median(nodes: readonly Node[], includeSizes: boolean): [number, number] {
  const orderedByX = axisOrder(nodes, includeSizes, true);
  const orderedByY = axisOrder(nodes, includeSizes, false);
  const middle = Math.trunc(nodes.length / 2);
  const atX = (i: number): Node => orderedByX[i] as Node;
  const atY = (i: number): Node => orderedByY[i] as Node;
  if (includeSizes) {
    let medianX = placedTopLeft(atX(middle)).x + atX(middle).width / 2;
    let medianY = placedTopLeft(atY(middle)).y + atY(middle).height / 2;
    if (nodes.length % 2 === 0) {
      medianX = (medianX + placedTopLeft(atX(middle - 1)).x + atX(middle - 1).width / 2) / 2;
      medianY = (medianY + placedTopLeft(atY(middle - 1)).y + atY(middle - 1).height / 2) / 2;
    }
    const cellSize = graphOf(nodes[0] as Node).cellSize;
    return [medianX / cellSize, medianY / cellSize];
  }
  let medianX = placedTopLeft(atX(middle)).x + 0.5;
  let medianY = placedTopLeft(atY(middle)).y + 0.5;
  if (nodes.length % 2 === 0) {
    medianX = (medianX + placedTopLeft(atX(middle - 1)).x) / 2;
    medianY = (medianY + placedTopLeft(atY(middle - 1)).y) / 2;
  }
  return [medianX, medianY];
}

/** Go's `medianToNeighbors`: the median of the node's placed placement neighbours. */
export function medianToNeighbors(
  node: Node,
  includeSizes: boolean,
  abductions: readonly EdgeAbduction[] | undefined
): [number, number] {
  return median(adjacents(node, abductions), includeSizes);
}

/** The vessel standing in for `near`, then the sentinel of the tree it is in. */
function placementStandIn(graph: Graph, near: Node): Node {
  let add = near;
  const { cluster, sequence } = near;
  if (cluster !== undefined && isActiveCluster(cluster)) add = cluster.vessel;
  else if (sequence !== undefined && isActiveSequence(sequence)) add = sequence.vessel;
  let tree = graph.nodeToTree.get(add);
  if (tree !== undefined) {
    while (tree.parent !== undefined) tree = tree.parent;
    add = sentinelNode(tree);
  }
  return add;
}

function matchesDirectedAbduction(
  abduction: EdgeAbduction,
  from: Node,
  to: Node,
  original: Node | undefined
): Node | undefined {
  return abduction.currentFrom === from && abduction.currentTo === to ? original : undefined;
}

/** Part of `abductedEndpoints`: the abduction's original end for the edge `node`–`other`. */
function abductionOriginal(abduction: EdgeAbduction, node: Node, other: Node): Node | undefined {
  return (
    matchesDirectedAbduction(abduction, node, other, abduction.originallyTo) ??
    matchesDirectedAbduction(abduction, other, node, abduction.originallyFrom)
  );
}

/**
 * Part of `abductedEndpoints`: `other`, or the original end of the first unused abduction of
 * the edge, which it marks used.
 */
function originalEndpoint(
  node: Node,
  other: Node,
  list: readonly EdgeAbduction[],
  used: boolean[]
): Node {
  for (let i = 0; i < list.length; i++) {
    if (used[i] === true) continue;
    const original = abductionOriginal(list[i] as EdgeAbduction, node, other);
    if (original !== undefined) {
      used[i] = true;
      return original;
    }
  }
  return other;
}

function abductedEndpoints(node: Node, abductions: readonly EdgeAbduction[] | undefined): Node[] {
  const result: Node[] = [];
  const list = abductions ?? [];
  const usedScratch = borrowEdgeAbductionBools(list.length);
  try {
    const used = usedScratch.values;
    for (const edge of node.edges) {
      const other = adjacent(node, edge);
      if (other.topLeft === undefined) continue;
      result.push(originalEndpoint(node, other, list, used));
    }
  } finally {
    returnEdgeAbductionBools(usedScratch);
  }
  return result;
}

function pushMemberNears(nears: Node[], members: readonly Node[]): void {
  for (const child of members) nears.push(...orderedNears(child));
}

function appendClusterNears(graph: Graph, node: Node, nears: Node[]): void {
  if (!node.isClusterVessel) return;
  const cluster = graph.clusters.get(node);
  if (cluster === undefined) throw new GoPanic('TALA cluster vessel has no cluster');
  pushMemberNears(nears, cluster.nodes);
}

function appendTreeNears(tree: Tree, nears: Node[]): void {
  const queue: Tree[] = [tree];
  while (queue.length > 0) {
    const current = queue.shift() as Tree;
    nears.push(...orderedNears(current.node));
    queue.push(...current.children);
  }
}

function memberNears(graph: Graph, node: Node): Node[] {
  const nears: Node[] = [];
  appendClusterNears(graph, node, nears);
  const sequence = graph.sequences.get(node);
  if (sequence !== undefined) pushMemberNears(nears, sequence.nodes);
  for (const tree of graph.trees.get(node) ?? []) appendTreeNears(tree, nears);
  return nears;
}

/**
 * Go's `adjacents`: the placed neighbours of `node` by edge (an abducted edge counts at its
 * original end); without any, its placed nears in its container; without those, the nears of
 * its members.
 */
export function adjacents(node: Node, abductions: readonly EdgeAbduction[] | undefined): Node[] {
  const result = abductedEndpoints(node, abductions);
  if (result.length !== 0) return result;
  const graph = graphOf(node);
  const nearResult: Node[] = [];
  for (const near of orderedNears(node)) {
    const standIn = placementStandIn(graph, near);
    if (standIn.topLeft !== undefined && isDescendantOf(standIn, node.container)) {
      nearResult.push(standIn);
    }
  }
  if (nearResult.length !== 0) return nearResult;
  for (const near of memberNears(graph, node)) {
    const add = placementStandIn(graph, near);
    if (add.topLeft !== undefined) nearResult.push(add);
  }
  return nearResult;
}

/** Go's `withinMaxSize`: the graph fits inside the supported placement bounds. */
export function withinMaxSize(graph: Graph): boolean {
  const bounds = boundingBox(graph);
  if (bounds === undefined) throw new GoPanic('TALA withinMaxSize found an unplaced node');
  const width = bounds.br.x - bounds.tl.x;
  const height = bounds.br.y - bounds.tl.y;
  return width <= MAX_GRAPH_SIZE && height <= MAX_GRAPH_SIZE;
}

/**
 * Go's `intersectsOtherNode`: the segment between the two centres crosses a node that is
 * neither of them, nor an ancestor or descendant of either.
 */
export function intersectsOtherNode(graph: Graph, first: Node, second: Node): boolean {
  const firstCenter = center(first);
  const secondCenter = center(second);
  for (const other of graph.nodes) {
    if (other === first || other === second) continue;
    if (isDescendantOf(first, other) || isDescendantOf(second, other)) continue;
    if (isDescendantOf(other, first) || isDescendantOf(other, second)) continue;
    if (passesThrough(other, firstCenter, secondCenter)) return true;
  }
  return false;
}
