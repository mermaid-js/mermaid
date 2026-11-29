// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/routing/ovg.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/routing/ovg.go (d2 411e9ce52): the points of
// the OVG's nodes, `addPorts`, `addNodesIntersections`, `addIntersections` and
// `connectPortsToCenter`. The points along edges, trees and tunnels are in
// ovg-edge-points.ts, the outer rings in ovg-boundaries.ts.

import { newPoint } from '../geo/point.ts';
import { Orientation } from '../geo/orientation.ts';
import { round } from '../go-math/mod.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import type { Node } from '../layoutgraph/node.ts';
import { center } from '../layoutgraph/node-geometry.ts';
import { centerPortIndices, snapPointPercentages } from '../nodeshape/ports.ts';
import { sortOrdered } from '../xsort/xsort.ts';
import { FloatSet } from './ovg.ts';
import type { OVG } from './ovg.ts';
import { addIntersectionCandidates } from './ovg-fastpath-loops.ts';
import { fixedOverlapsForBuild, newOVGPointProximityIndex, newOVGPortIndex } from './ovg-index.ts';
import { addPortOwner, setCenterPort } from './ovg-node.ts';
import type { OVGNode } from './ovg-node.ts';
import { checkedOVGIntersectionCount } from './ovg-resource.ts';
import type { OVGBuildGuard } from './ovg-resource.ts';

/** The side of each snap point group, in `SnapPointPercentages` order. */
const SIDES: readonly Orientation[] = [
  Orientation.Top,
  Orientation.Left,
  Orientation.Bottom,
  Orientation.Right,
];

/**
 * The containers' children that need no ports: when no child of a container has an edge,
 * none of them is a route's end.
 */
function childrenWithoutRoutes(graph: Graph, guard: OVGBuildGuard): Set<Node> {
  const skip = new Set<Node>();
  for (const children of graph.containers.values()) {
    guard.step();
    let has = false;
    for (const child of children) {
      guard.step();
      if (child.edges.length > 0) {
        has = true;
        break;
      }
    }
    if (has) continue;
    for (const child of children) {
      guard.step();
      skip.add(child);
    }
  }
  return skip;
}

/** Go's `(*OVG).addPorts`: an OVG node for each snap point of each node in the bounds. */
export function addPorts(ovg: OVG, graph: Graph, guard: OVGBuildGuard): void {
  const skipPorts = childrenWithoutRoutes(graph, guard);
  for (const node of ovg.nodesInsideBoundingBox) {
    guard.step();
    if (skipPorts.has(node)) continue;
    const ports: OVGNode[] = [];
    ovg.ports.set(node, ports);
    const t = node.topLeft as { x: number; y: number };
    snapPointPercentages(node.shape).forEach((relativePoints, i) => {
      guard.step();
      for (const point of relativePoints) {
        guard.step();
        const port = guard.addPoint(
          ovg,
          newPoint(
            t.x + round(node.width * point.xPercentage),
            t.y + round(node.height * point.yPercentage)
          )
        );
        ports.push(port);
        // Go's zero Orientation (TopLeft) for a group past the four sides.
        addPortOwner(port, node, SIDES[i] ?? Orientation.TopLeft, false);
      }
    });
    for (const index of centerPortIndices(node.shape)) {
      guard.step();
      setCenterPort(ports[index] as OVGNode, node);
    }
  }
}

/** Go's `(*OVG).addNodesIntersections`: the grid of the x and y of every OVG node so far. */
export function addNodesIntersections(ovg: OVG, graph: Graph, guard: OVGBuildGuard): void {
  const xs = new FloatSet();
  const ys = new FloatSet();
  for (const node of ovg.nodes) {
    guard.step();
    xs.add(node.point.x);
    ys.add(node.point.y);
  }
  addIntersections(ovg, graph, xs, ys, guard);
}

/**
 * Go's `(*OVG).addIntersections`: the candidates of the grid `xs` by `ys`, reserved in full
 * before any is made, so that a limit fails early and the same way each time.
 */
export function addIntersections(
  ovg: OVG,
  graph: Graph,
  xs: FloatSet,
  ys: FloatSet,
  guard: OVGBuildGuard
): void {
  const candidateCount = checkedOVGIntersectionCount(xs.size, ys.size);
  guard.reserveCandidates(candidateCount);
  guard.reserveWork(candidateCount);
  const xOrder = xs.toArray();
  guard.reserveSortWork(xOrder.length);
  sortOrdered(xOrder);
  const yOrder = ys.toArray();
  guard.reserveSortWork(yOrder.length);
  sortOrdered(yOrder);
  const fixedOverlaps = fixedOverlapsForBuild(ovg, graph, graph.nodes, guard);
  const portIndex = newOVGPortIndex(ovg.ports, graph, fixedOverlaps, guard);
  const proximityIndex = newOVGPointProximityIndex(graph, xOrder, guard);
  addIntersectionCandidates(ovg, xOrder, yOrder, portIndex, proximityIndex, guard);
}

/**
 * Go's `(*OVG).connectPortsToCenter`: a center node for each node in the bounds, joined to its
 * ports. The center of an invisible node is an ordinary point.
 */
export function connectPortsToCenter(ovg: OVG, guard: OVGBuildGuard): void {
  for (const node of ovg.nodesInsideBoundingBox) {
    guard.step();
    const centerNode = guard.newCandidateNode(center(node));
    ovg.centers.set(node, centerNode);
    if (!node.isInvisible) centerNode.isNodeCenter = true;
    guard.addNodeUnchecked(ovg, centerNode);
    for (const portNode of ovg.ports.get(node) ?? []) guard.connect(ovg, centerNode, portNode);
  }
}
