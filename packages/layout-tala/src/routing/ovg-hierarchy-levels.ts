// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/routing/ovg_hierarchy.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/routing/ovg_hierarchy.go (d2 411e9ce52): the
// level points of a hierarchy's OVG, `addHierarchyLevelNodes`,
// `addBoundaryNodesAboveLevelNodes`, `addPortAlignedNodes` and `addLevelNodes`. The hierarchy
// runs top to bottom here: newOVGForHierarchy has mirrored or transposed it.

import { newPoint } from '../geo/point.ts';
import type { Point } from '../geo/point.ts';
import { Orientation } from '../geo/orientation.ts';
import { isLoop } from '../layoutgraph/edge.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import type { Hierarchy } from '../layoutgraph/hierarchy.ts';
import { compareEntityIds } from '../layoutgraph/id.ts';
import type { Node } from '../layoutgraph/node.ts';
import { adjacent } from '../layoutgraph/node-geometry.ts';
import { compareNumbers } from '../go-sort/sort.ts';
import { sortFunc, sortOrdered } from '../xsort/xsort.ts';
import { appendTo, FloatSet } from './ovg.ts';
import type { OVG } from './ovg.ts';
import { addIntersections } from './ovg-points.ts';
import type { OVGBuildGuard } from './ovg-resource.ts';
import { OVG_PADDING } from './tuning.ts';

/**
 * Go's `(*OVG).addHierarchyLevelNodes`: lanes between and beside the levels of a hierarchy,
 * on a grid of the OVG padding so that they line up across levels, and the grid of their
 * intersections.
 */
export function addHierarchyLevelNodes(
  ovg: OVG,
  graph: Graph,
  hierarchy: Hierarchy,
  guard: OVGBuildGuard
): void {
  const levelToNodes = new Map<number, Node[]>();
  for (const [n, level] of hierarchy.levels) {
    guard.step();
    appendTo(levelToNodes, level, n);
  }
  // A container can own only some of the placement's levels.
  const levels: number[] = [];
  for (const level of levelToNodes.keys()) {
    guard.step();
    levels.push(level);
  }
  guard.reserveSortWork(levels.length);
  sortOrdered(levels);
  const rows = levels.map((level) => {
    const nodes = levelToNodes.get(level) ?? [];
    guard.reserveSortWork(nodes.length);
    sortFunc(nodes, (a, b) => {
      const byX = compareNumbers((a.topLeft as Point).x, (b.topLeft as Point).x);
      return byX === 0 ? compareEntityIds(a.id, b.id) : byX;
    });
    return nodes;
  });
  const { tl, br } = guard.ovgBoundingBox(ovg);
  // Align the bounds to the padding, one interval out on each side, so that a lane passes
  // before the first node and after the last.
  tl.x -= OVG_PADDING;
  tl.x = Math.floor(tl.x / OVG_PADDING) * OVG_PADDING;
  const width = Math.ceil((br.x - tl.x) / OVG_PADDING) * OVG_PADDING;
  br.x = tl.x + width + OVG_PADDING;
  const ys = new FloatSet();
  for (let level = 1; level < rows.length; level++) {
    guard.step();
    const above = rows[level - 1] as Node[];
    const below = rows[level] as Node[];
    const levelYs = addBoundaryNodesAboveLevelNodes(
      ovg,
      above,
      below,
      hierarchy.levels,
      { leftX: tl.x, rightX: br.x },
      guard
    );
    addPortAlignedNodes(ovg, above, below, levelYs, guard);
    for (const y of levelYs) ys.add(y);
  }
  const xs = addLevelNodes(ovg, rows, tl.x, br.x, guard);
  addIntersections(ovg, graph, xs, ys, guard);
}

/**
 * Go's `addBoundaryNodesAboveLevelNodes`: horizontal lanes between two levels, one per edge
 * coming from above (at most one per padding of the gap), as points at the left and right
 * bounds. Returns their y.
 */
export function addBoundaryNodesAboveLevelNodes(
  ovg: OVG,
  nodesAbove: readonly Node[],
  nodesBelow: readonly Node[],
  levels: ReadonlyMap<Node, number>,
  bounds: { readonly leftX: number; readonly rightX: number },
  guard: OVGBuildGuard
): number[] {
  let nodesBelowMinY = Infinity;
  let nEdgesAbove = 1.0;
  for (const node of nodesBelow) {
    guard.step();
    nodesBelowMinY = Math.min(nodesBelowMinY, (node.topLeft as Point).y);
    for (const e of node.edges) {
      guard.step();
      const level = levels.get(adjacent(node, e));
      // A hierarchy node can be joined to nodes outside the hierarchy.
      if (isLoop(e) || level === undefined) continue;
      if (level < (levels.get(node) ?? 0)) nEdgesAbove++;
    }
  }
  let nodesAboveMaxY = -Infinity;
  for (const node of nodesAbove) {
    guard.step();
    nodesAboveMaxY = Math.max(nodesAboveMaxY, (node.topLeft as Point).y + node.height);
  }
  const levelDistance = nodesBelowMinY - nodesAboveMaxY;
  const maxHorizontalLines = levelDistance / OVG_PADDING;
  const nHorizontalLines = Math.min(nEdgesAbove, maxHorizontalLines);
  const pad = Math.max(Math.ceil(levelDistance / nHorizontalLines), OVG_PADDING);
  const ys: number[] = [];
  let y = nodesBelowMinY;
  for (let i = 0; i < Math.trunc(nHorizontalLines) - 1; i++) {
    guard.step();
    y -= pad;
    ys.push(y);
    guard.addPoint(ovg, newPoint(bounds.leftX, y));
    guard.addPoint(ovg, newPoint(bounds.rightX, y));
  }
  return ys;
}

/**
 * Go's `addPortAlignedNodes`: on each lane, points in line with the bottom ports of the level
 * above and the top ports of the level below.
 */
export function addPortAlignedNodes(
  ovg: OVG,
  nodesAbove: readonly Node[],
  nodesBelow: readonly Node[],
  ys: readonly number[],
  guard: OVGBuildGuard
): void {
  for (const y of ys) {
    guard.step();
    for (const [nodes, side] of [
      [nodesAbove, Orientation.Bottom],
      [nodesBelow, Orientation.Top],
    ] as const) {
      for (const node of nodes) {
        guard.step();
        for (const port of guard.portsByOrientation(ovg, node, side)) {
          guard.addPoint(ovg, newPoint(port.point.x, y));
        }
      }
    }
  }
}

/**
 * Go's `addLevelNodes`: along each level, points on the padding grid in line with the side
 * ports of the siblings next to them. Returns the x of the grid lines used.
 */
export function addLevelNodes(
  ovg: OVG,
  levelToNodes: readonly (readonly Node[])[],
  minXBound: number,
  maxXBound: number,
  guard: OVGBuildGuard
): FloatSet {
  const xs = new FloatSet();
  for (const row of levelToNodes) {
    guard.step();
    let isLastNode = false;
    let ni = 0;
    let node = row[ni] as Node;
    let ports = guard.portsByOrientation(ovg, node, Orientation.Left);
    for (let x = minXBound; x <= maxXBound; x += OVG_PADDING) {
      guard.step();
      xs.add(x);
      for (const port of ports) guard.addPoint(ovg, newPoint(x, port.point.y));
      // Go's test, as written: for a NaN x, `!(x >= …)` is not `x < …`.
      if (isLastNode || !(x >= (node.topLeft as Point).x - OVG_PADDING)) continue;
      // Jump to the grid line after this node, and use its right ports from there.
      const nextX = (node.topLeft as Point).x + node.width;
      x = Math.ceil(nextX / OVG_PADDING) * OVG_PADDING;
      ports = guard.portsByOrientation(ovg, node, Orientation.Right);
      isLastNode = ni === row.length - 1;
      if (!isLastNode) {
        // With a sibling to the right, its left ports too.
        ni++;
        node = row[ni] as Node;
        ports = [...ports, ...guard.portsByOrientation(ovg, node, Orientation.Left)];
      }
    }
  }
  return xs;
}
