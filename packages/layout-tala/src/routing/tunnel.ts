// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/routing/tunnel.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/routing/tunnel.go (d2 411e9ce52): the tunnels
// the OVG build makes, `TunnelEntry`, `Tunnel`, `Range`, `tunnelRangesBetween` with
// `tunnelRangesBetweenChecked`, `buildTunnelsBetween` and `buildTunnels`, and the route-guard
// variants (`tunnelRangesBetweenGuarded`, `isDescendantOfWithRouteGuard`, #1476), which
// post-processing (#1477) calls with its stage guard.

import { newPoint } from '../geo/point.ts';
import type { Point } from '../geo/point.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import type { Node } from '../layoutgraph/node.ts';
import {
  isBlocked,
  isVisibilityGraphCandidate,
  sequenceLast,
} from '../layoutgraph/node-routing.ts';
import { adjacent, isTable } from '../layoutgraph/node-geometry.ts';
import { round } from '../go-math/mod.ts';
import { stepWedgeWidth } from '../shape/step.ts';
import { addPortMetadata } from './ovg-node.ts';
import type { OVGNode } from './ovg-node.ts';
import type { OVGBuildGuard } from './ovg-resource.ts';
import type { RouteWorkGuard } from './route-stage-guard.ts';
import { SEGMENT_SPACING_BUFFER } from './tuning.ts';

/** Go's `TunnelEntry`: one end of a tunnel, on the side of its node. */
export interface TunnelEntry {
  node: Node;
  ovgNode: OVGNode;
}

/**
 * Go's `NewTunnelEntry`. A tunnel end is an unrestricted port: its owner is registered as the
 * entry is made, so every port has the same metadata before the OVG merges points.
 */
export function newTunnelEntry(node: Node, ovgNode: OVGNode): TunnelEntry {
  addPortMetadata(ovgNode, node, { directions: 0, isCenterPort: false });
  return { node, ovgNode };
}

/** Go's `Tunnel`: a straight lane between two facing sides of adjacent nodes. */
export interface Tunnel {
  entryA: TunnelEntry;
  entryB: TunnelEntry;
}

/** Go's `Range`: an open stretch of the sides two nodes share. */
export interface Range {
  start: number;
  end: number;
}

/** The steps and the ancestry test that `tunnelRangesBetweenChecked` charges with. */
export interface TunnelSteps {
  step(): void;
  isDescendant(descendant: Node, ancestor: Node): boolean;
}

/** Go's `tunnelRangesBetween`: the build's ranges, charged to its guard. */
export function tunnelRangesBetween(
  graph: Graph,
  nodeA: Node,
  nodeB: Node,
  filterOutShortTunnels: boolean,
  guard: OVGBuildGuard
): { ranges: Range[] | undefined; visibleHorizontally: boolean } {
  return tunnelRangesBetweenChecked(graph, nodeA, nodeB, filterOutShortTunnels, {
    step: () => {
      guard.step();
    },
    isDescendant: (descendant, ancestor) => guard.isDescendantOf(descendant, ancestor),
  });
}

/** Go's `tunnelRangesBetweenGuarded`: the ranges, charged to a routing stage's guard. */
export function tunnelRangesBetweenGuarded(
  graph: Graph,
  nodeA: Node,
  nodeB: Node,
  filterOutShortTunnels: boolean,
  guard: RouteWorkGuard
): { ranges: Range[] | undefined; visibleHorizontally: boolean } {
  return tunnelRangesBetweenChecked(graph, nodeA, nodeB, filterOutShortTunnels, {
    step: () => {
      guard.step();
    },
    isDescendant: (descendant, ancestor) =>
      isDescendantOfWithRouteGuard(descendant, ancestor, guard),
  });
}

/**
 * Go's `isDescendantOfWithRouteGuard`: `descendant` is `ancestor` or below it, through
 * containers and the vessels of clusters and sequences, one step for each level. `undefined`
 * is the root.
 */
export function isDescendantOfWithRouteGuard(
  descendant: Node | undefined,
  ancestor: Node | undefined,
  guard: RouteWorkGuard
): boolean {
  for (let current = descendant; ; ) {
    guard.step();
    if (ancestor === current) return true;
    if (current === undefined) return false;
    if (current.container !== undefined) current = current.container;
    else if (current.cluster !== undefined) current = current.cluster.vessel;
    else if (current.sequence !== undefined) current = current.sequence.vessel;
    else return ancestor === undefined;
  }
}

/**
 * Go's `tunnelRangesBetweenChecked`: the stretches of the sides that `nodeA` and `nodeB`
 * share (across their gap, left-right or top-bottom) that no node between them covers.
 * `undefined` when they do not face each other or a node blocks them.
 */
export function tunnelRangesBetweenChecked(
  graph: Graph,
  nodeA: Node,
  nodeB: Node,
  filterOutShortTunnels: boolean,
  steps: TunnelSteps
): { ranges: Range[] | undefined; visibleHorizontally: boolean } {
  const visibleHorizontally = facing(nodeA, nodeB, steps);
  if (visibleHorizontally === undefined) return { ranges: undefined, visibleHorizontally: false };
  steps.step();
  let ranges: Range[] = [sharedSpan(nodeA, nodeB, visibleHorizontally)];
  for (const other of graph.nodes) {
    steps.step();
    if (other === nodeA || other === nodeB || nested(other, nodeA, nodeB, steps)) continue;
    // The test assumes an order, so it is made both ways.
    if (
      isBlocked(other, nodeA, nodeB, true, visibleHorizontally) ||
      isBlocked(other, nodeB, nodeA, true, visibleHorizontally)
    ) {
      return { ranges: undefined, visibleHorizontally: false };
    }
    if (!isBetweenAlong(other, nodeA, nodeB, visibleHorizontally)) continue;
    const cut = { other, horizontally: visibleHorizontally, filterOutShortTunnels };
    ranges = cutRanges(ranges, cut, steps);
  }
  return { ranges, visibleHorizontally };
}

/** Whether the two nodes face each other left to right (true), top to bottom (false), or not. */
function facing(nodeA: Node, nodeB: Node, steps: TunnelSteps): boolean | undefined {
  steps.step();
  if (isVisibilityGraphCandidate(nodeA, true, false, true, nodeB, 0)) return true;
  steps.step();
  return isVisibilityGraphCandidate(nodeA, false, false, true, nodeB, 0) ? false : undefined;
}

/** A node between the ends, and how its cuts are kept. */
interface Cut {
  readonly other: Node;
  readonly horizontally: boolean;
  readonly filterOutShortTunnels: boolean;
}

/** The ranges once `other` has cut them, without those too short for one tunnel. */
function cutRanges(ranges: readonly Range[], cut: Cut, steps: TunnelSteps): Range[] {
  const newRanges: Range[] = [];
  for (const r of ranges) {
    steps.step();
    newRanges.push(...cutRange(r, cut.other, cut.horizontally));
  }
  const kept: Range[] = [];
  for (const s of newRanges) {
    steps.step();
    if (!cut.filterOutShortTunnels || s.end - s.start >= SEGMENT_SPACING_BUFFER) kept.push(s);
  }
  return kept;
}

/** Go's four `isDescendant` calls: `other` is nested with one of the two ends. */
function nested(other: Node, nodeA: Node, nodeB: Node, steps: TunnelSteps): boolean {
  const otherBelowA = steps.isDescendant(other, nodeA);
  const aBelowOther = steps.isDescendant(nodeA, other);
  const otherBelowB = steps.isDescendant(other, nodeB);
  const bBelowOther = steps.isDescendant(nodeB, other);
  return otherBelowA || aBelowOther || otherBelowB || bBelowOther;
}

/** The stretch the two sides share, across the axis they face each other along. */
function sharedSpan(nodeA: Node, nodeB: Node, visibleHorizontally: boolean): Range {
  const a = nodeA.topLeft as Point;
  const b = nodeB.topLeft as Point;
  if (visibleHorizontally) {
    return {
      start: Math.max(a.y, b.y),
      end: Math.min(a.y + nodeA.height, b.y + nodeB.height),
    };
  }
  let nodeARight = a.x + nodeA.width;
  let nodeBRight = b.x + nodeB.width;
  // A sequence step's top and bottom are shorter by its wedge, except the last step's.
  if (nodeA.sequence !== undefined && sequenceLast(nodeA.sequence) !== nodeA) {
    nodeARight -= stepWedgeWidth(nodeA.width);
  }
  if (nodeB.sequence !== undefined && sequenceLast(nodeB.sequence) !== nodeB) {
    nodeBRight -= stepWedgeWidth(nodeB.width);
  }
  return { start: Math.max(a.x, b.x), end: Math.min(nodeARight, nodeBRight) };
}

/** `other` starts strictly between the two ends along the axis they face along. */
function isBetweenAlong(other: Node, nodeA: Node, nodeB: Node, horizontally: boolean): boolean {
  const o = other.topLeft as Point;
  const a = nodeA.topLeft as Point;
  const b = nodeB.topLeft as Point;
  const [ov, av, bv] = horizontally ? [o.x, a.x, b.x] : [o.y, a.y, b.y];
  return (av < ov && ov < bv) || (bv < ov && ov < av);
}

/**
 * How a node between the ends changes one range: (a) removes it, (b) splits it, (c) shortens
 * it, or (d) leaves it.
 */
function cutRange(r: Range, other: Node, horizontally: boolean): Range[] {
  const o = other.topLeft as Point;
  const start = horizontally ? o.y : o.x;
  const end = start + (horizontally ? other.height : other.width);
  if (start <= r.start && end >= r.end) return [];
  if (start > r.start && end < r.end) {
    return [
      { start: r.start, end: start },
      { start: end, end: r.end },
    ];
  }
  if (start <= r.start && end < r.end && end > r.start) return [{ start: end, end: r.end }];
  if (start > r.start && end >= r.end && start < r.end) return [{ start: r.start, end: start }];
  return [r];
}

/**
 * Go's `buildTunnelsBetween`: tunnels between two unnested nodes that face each other, as
 * many as fit their open ranges, up to the number of edges between them.
 */
export function buildTunnelsBetween(
  graph: Graph,
  nodeA: Node,
  nodeB: Node,
  guard: OVGBuildGuard
): Tunnel[] {
  const aBelowB = guard.isDescendantOf(nodeA, nodeB);
  const bBelowA = guard.isDescendantOf(nodeB, nodeA);
  if (aBelowB || bBelowA) return [];
  const { ranges, visibleHorizontally } = tunnelRangesBetween(graph, nodeA, nodeB, true, guard);
  if (ranges === undefined) return [];
  const fit = { edges: 0 };
  for (const otherE of nodeA.edges) {
    guard.step();
    if (adjacent(nodeA, otherE) === nodeB) fit.edges++;
  }
  const tunnels: Tunnel[] = [];
  for (const r of ranges) {
    guard.step();
    const numTunnelsFit = Math.min(
      Math.floor((r.end - r.start) / SEGMENT_SPACING_BUFFER),
      fit.edges
    );
    for (let i = 1.0; i <= numTunnelsFit; i++) {
      guard.step();
      const val = round(r.start + (i * (r.end - r.start)) / (numTunnelsFit + 1));
      const at = () => (visibleHorizontally ? newPoint(0, val) : newPoint(val, 0));
      const nodeAEntry = guard.newDerivedNode(at());
      const nodeBEntry = guard.newDerivedNode(at());
      guard.step();
      const tunnel: Tunnel = {
        entryA: newTunnelEntry(nodeA, nodeAEntry),
        entryB: newTunnelEntry(nodeB, nodeBEntry),
      };
      placeEntries(tunnel, nodeA, nodeB, visibleHorizontally);
      tunnels.push(tunnel);
      fit.edges--;
    }
  }
  return tunnels;
}

/** Puts a tunnel's entries on the facing sides of its two nodes. */
function placeEntries(tunnel: Tunnel, nodeA: Node, nodeB: Node, horizontally: boolean): void {
  const a = nodeA.topLeft as Point;
  const b = nodeB.topLeft as Point;
  const pa = tunnel.entryA.ovgNode.point;
  const pb = tunnel.entryB.ovgNode.point;
  if (horizontally) {
    if (a.x > b.x) {
      pa.x = a.x;
      pb.x = b.x + nodeB.width;
    } else {
      pa.x = a.x + nodeA.width;
      pb.x = b.x;
    }
  } else if (a.y > b.y) {
    pa.y = a.y;
    pb.y = b.y + nodeB.height;
  } else {
    pa.y = a.y + nodeA.height;
    pb.y = b.y;
  }
}

/**
 * Go's `buildTunnels`: tunnels for each pair of adjacent nodes, once per pair, leaving out
 * cluster members, tree nodes and tables.
 */
export function buildTunnels(graph: Graph, guard: OVGBuildGuard): Tunnel[] {
  const out: Tunnel[] = [];
  const specialNodes = specialNodesOf(graph, guard);
  const searched = new Map<Node, Set<Node>>();
  for (const n of graph.nodes) {
    guard.step();
    if (specialNodes.has(n) || isTable(n)) continue;
    for (const e of n.edges) {
      guard.step();
      const adj = adjacent(n, e);
      if (adj === n || specialNodes.has(adj) || searched.get(n)?.has(adj) === true) continue;
      markSearched(searched, n, adj);
      markSearched(searched, adj, n);
      out.push(...buildTunnelsBetween(graph, n, adj, guard));
    }
  }
  return out;
}

/** The nodes that get no tunnels: cluster members and tree nodes. */
function specialNodesOf(graph: Graph, guard: OVGBuildGuard): Set<Node> {
  const special = new Set<Node>();
  for (const c of graph.clusters.values()) {
    guard.step();
    for (const cn of c.nodes) {
      guard.step();
      special.add(cn);
    }
  }
  for (const n of graph.nodeToTree.keys()) {
    guard.step();
    special.add(n);
  }
  return special;
}

function markSearched(searched: Map<Node, Set<Node>>, from: Node, to: Node): void {
  const set = searched.get(from);
  if (set === undefined) searched.set(from, new Set([to]));
  else set.add(to);
}
