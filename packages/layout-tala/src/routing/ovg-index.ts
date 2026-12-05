// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/routing/ovg_resource.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/routing/ovg_resource.go (d2 411e9ce52): the
// build's indexes, `ovgPointProximityIndex`, `fixedOverlapsForBuild`, `ovgPortIndex` with
// `sortedPortOwners`, `comparePortOwners` and `reservePortAxisSortWork`.

import { boxesOverlap } from '../geo/box.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { compareNodeIdentity } from '../layoutgraph/node-geometry.ts';
import type { Node } from '../layoutgraph/node.ts';
import { MIN_ROUTE_NODE_CLEARANCE } from '../layoutgraph/geometry-policy.ts';
import { compareNumbers, sortFloat64s } from '../go-sort/sort.ts';
import { sortFunc, sortOrdered } from '../xsort/xsort.ts';
import { appendTo } from './ovg.ts';
import type { OVG } from './ovg.ts';
import type { OVGNode } from './ovg-node.ts';
import type { OVGBuildGuard } from './ovg-resource.ts';

/**
 * Go's `ovgPointProximityIndex`: for each candidate x, the nodes (not containers, in graph
 * order) whose near box can hold a point on that line. `isPointNear` stays the exact test.
 */
export interface OVGPointProximityIndex {
  readonly byX: Map<number, Node[]>;
}

/** Go's `newOVGPointProximityIndex`. */
export function newOVGPointProximityIndex(
  graph: Graph,
  xs: readonly number[],
  guard: OVGBuildGuard
): OVGPointProximityIndex {
  const byX = new Map<number, Node[]>();
  for (const x of xs) {
    guard.step();
    for (const node of graph.nodes) {
      guard.step();
      if (node.isContainer) continue;
      const left = (node.topLeft?.x ?? NaN) - MIN_ROUTE_NODE_CLEARANCE;
      const right = (node.topLeft?.x ?? NaN) + node.width + MIN_ROUTE_NODE_CLEARANCE;
      if (left <= x && right >= x) appendTo(byX, x, node);
    }
  }
  return { byX };
}

/**
 * Go's `(*OVG).fixedOverlapsForBuild`: the pinned nodes (or nodes in pinned containers) that
 * overlap a node they are not nested with, and the pinned nodes they overlap. Routing ignores
 * them as obstacles. Cached per graph and node list.
 */
export function fixedOverlapsForBuild(
  ovg: OVG,
  graph: Graph,
  nodes: readonly Node[],
  guard: OVGBuildGuard
): ReadonlySet<Node> {
  for (const entry of ovg.fixedOverlapsCache) {
    guard.step();
    const same = guard.sameNodes(entry.nodes, nodes);
    if (entry.graph === graph && same) return entry.overlaps;
  }
  const fixedNodes: Node[] = [];
  for (const node of nodes) {
    guard.step();
    if (guard.hasFixedAncestor(node)) fixedNodes.push(node);
  }
  const overlaps = new Set<Node>();
  for (const node of fixedNodes) {
    if (overlaps.has(node)) continue;
    const other = firstOverlap(node, nodes, guard);
    if (other === undefined) continue;
    overlaps.add(node);
    if (guard.hasFixedAncestor(other)) overlaps.add(other);
  }
  ovg.fixedOverlapsCache.push({ graph, nodes: [...nodes], overlaps });
  return overlaps;
}

/** The first of `nodes` that overlaps `node` and is not nested with it. */
function firstOverlap(node: Node, nodes: readonly Node[], guard: OVGBuildGuard): Node | undefined {
  for (const other of nodes) {
    guard.step();
    const nodeBelowOther = guard.isDescendantOf(node, other);
    const otherBelowNode = guard.isDescendantOf(other, node);
    if (node === other || nodeBelowOther || otherBelowNode) continue;
    if (boxesOverlap(node, other)) return other;
  }
  return undefined;
}

/**
 * Go's `ovgPortIndex`: the ports by axis, the owners in a fixed order with the owners on each
 * axis, and the graph nodes (not containers, not fixed overlaps, in graph order) that can
 * block a segment along each port axis.
 */
export interface OVGPortIndex {
  readonly xByY: Map<number, number[]>;
  readonly yByX: Map<number, number[]>;
  readonly owners: Node[];
  readonly ownersByX: Map<number, number[]>;
  readonly ownersByY: Map<number, number[]>;
  readonly verticalBlockers: Map<number, Node[]>;
  readonly horizontalBlockers: Map<number, Node[]>;
}

/** Go's `newOVGPortIndex`. */
export function newOVGPortIndex(
  ports: ReadonlyMap<Node, OVGNode[]>,
  graph: Graph | undefined,
  fixedOverlaps: ReadonlySet<Node>,
  guard: OVGBuildGuard
): OVGPortIndex {
  const index: OVGPortIndex = {
    xByY: new Map(),
    yByX: new Map(),
    owners: [],
    ownersByX: new Map(),
    ownersByY: new Map(),
    verticalBlockers: new Map(),
    horizontalBlockers: new Map(),
  };
  for (const owner of sortedPortOwners(ports)) {
    guard.step();
    const ownerIndex = index.owners.length;
    index.owners.push(owner);
    for (const port of ports.get(owner) ?? []) {
      guard.step();
      appendTo(index.xByY, port.point.y, port.point.x);
      appendTo(index.yByX, port.point.x, port.point.y);
      appendTo(index.ownersByX, port.point.x, ownerIndex);
      appendTo(index.ownersByY, port.point.y, ownerIndex);
    }
  }
  reservePortAxisSortWork(index.xByY, guard);
  reservePortAxisSortWork(index.yByX, guard);
  if (graph !== undefined) {
    // A port-to-candidate segment is axis aligned: keep the blockers of each port axis, and
    // passesThrough stays the exact test.
    indexBlockers(index.ownersByX, index.verticalBlockers, graph, fixedOverlaps, true, guard);
    indexBlockers(index.ownersByY, index.horizontalBlockers, graph, fixedOverlaps, false, guard);
  }
  return index;
}

function indexBlockers(
  axes: ReadonlyMap<number, unknown>,
  blockers: Map<number, Node[]>,
  graph: Graph,
  fixedOverlaps: ReadonlySet<Node>,
  vertical: boolean,
  guard: OVGBuildGuard
): void {
  for (const coordinate of axes.keys()) {
    guard.step();
    for (const node of graph.nodes) {
      guard.step();
      if (crossesAxis(node, fixedOverlaps, vertical, coordinate)) {
        appendTo(blockers, coordinate, node);
      }
    }
  }
}

/** A placed node, not a container or fixed overlap, whose span holds the axis coordinate. */
function crossesAxis(
  node: Node,
  fixedOverlaps: ReadonlySet<Node>,
  vertical: boolean,
  coordinate: number
): boolean {
  if (node.topLeft === undefined || node.isContainer || fixedOverlaps.has(node)) return false;
  const start = vertical ? node.topLeft.x : node.topLeft.y;
  const size = vertical ? node.width : node.height;
  return Math.min(start, start + size) <= coordinate && coordinate <= Math.max(start, start + size);
}

/**
 * Go's `sortedPortOwners`: the owners of `ports` by id, then geometry (copies of a node share
 * its id). The index numbers its owners in this order, so the work charged does not depend on
 * map order.
 */
export function sortedPortOwners(ports: ReadonlyMap<Node, unknown>): Node[] {
  const owners = [...ports.keys()];
  sortFunc(owners, comparePortOwners);
  return owners;
}

const ownerX = (n: Node): number => (n.topLeft === undefined ? 0 : n.topLeft.x);
const ownerY = (n: Node): number => (n.topLeft === undefined ? 0 : n.topLeft.y);

function comparePortOwnerGeometry(a: Node, b: Node): number {
  return (
    compareNumbers(ownerX(a), ownerX(b)) ||
    compareNumbers(ownerY(a), ownerY(b)) ||
    compareNumbers(a.width, b.width) ||
    compareNumbers(a.height, b.height)
  );
}

/** Go's `comparePortOwners`. */
export function comparePortOwners(a: Node | undefined, b: Node | undefined): number {
  if (a === b) return 0;
  return compareNodeIdentity(a, b) || comparePortOwnerGeometry(a as Node, b as Node);
}

/**
 * Go's `reservePortAxisSortWork`: charges each axis list's sort, smallest charge first (in
 * map order the failing charge would vary), then sorts the lists.
 */
export function reservePortAxisSortWork(
  axis: ReadonlyMap<number, number[]>,
  guard: OVGBuildGuard
): void {
  const lengths = [...axis.values()].map((values) => values.length);
  sortOrdered(lengths);
  for (const length of lengths) guard.reserveSortWork(length);
  for (const values of axis.values()) sortFloat64s(values);
}
