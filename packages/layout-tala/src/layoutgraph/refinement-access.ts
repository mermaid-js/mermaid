// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/layoutgraph),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/layoutgraph (d2 411e9ce52): what the placement
// refinement stages (#1472) read of the layout graph and no earlier ticket ported.
// edge.go: `segmentCount` (exported as `NumSegments`), `isAxisAligned` (`IsAxisAligned`).
// node.go: `HasLeakyEdge` (with `dfsWalk`, in graph-walk.ts), `orthogonalDistanceTo` (`OrthogonalDistanceTo`),
// `spillsOutOf` (`SpillsOutOf`). sequence.go: `findAbductedNodeByEdge` (`AbductedNodeByEdge`).
// layout.go: `ClusterRDFSOrder`. The exported names are in placement_access.go.

import { precisionCompare } from '../geo/precision.ts';
import { newPoint } from '../geo/point.ts';
import { hasTableColumn } from './edge-arrows.ts';
import type { Edge } from './edge.ts';
import { facingTablePorts } from './edge-table-ports.ts';
import { AXIS_ALIGNMENT_TOLERANCE } from './geometry-policy.ts';
import { containerRdfsOrderUnbounded } from './graph-placement.ts';
import type { Graph } from './graph.ts';
import { dfsWalk } from './graph-walk.ts';
import { adjacent, isDescendantOf } from './node-geometry.ts';
import { containsPointOnBox } from './node-routing.ts';
import type { Node } from './node.ts';
import type { Sequence } from './sequence.ts';
import { placedTopLeft } from './node-deref.ts';

/** Go's `(*Edge).segmentCount` (`NumSegments`): one less than the route's points. */
export function numSegments(edge: Edge): number {
  return edge.points.length - 1;
}

/** Go's `isAxisAligned` for an edge with a table column. */
function tableEdgeIsAxisAligned(edge: Edge): boolean {
  const ports = facingTablePorts(edge, undefined, undefined);
  const from = placedTopLeft(edge.from);
  const to = placedTopLeft(edge.to);
  if (ports.hasFrom && ports.hasTo && ports.from !== undefined && ports.to !== undefined) {
    return precisionCompare(ports.from.y, ports.to.y, AXIS_ALIGNMENT_TOLERANCE) === 0;
  }
  if (ports.hasFrom && ports.from !== undefined) {
    return (
      precisionCompare(ports.from.y, to.y + edge.to.height / 2, AXIS_ALIGNMENT_TOLERANCE) === 0
    );
  }
  if (ports.hasTo && ports.to !== undefined) {
    return (
      precisionCompare(ports.to.y, from.y + edge.from.height / 2, AXIS_ALIGNMENT_TOLERANCE) === 0
    );
  }
  // Stacked tables count as aligned when one of their sides is.
  return (
    precisionCompare(from.x, to.x, AXIS_ALIGNMENT_TOLERANCE) === 0 ||
    precisionCompare(from.x + edge.from.width, to.x + edge.to.width, AXIS_ALIGNMENT_TOLERANCE) === 0
  );
}

/**
 * Go's `(*Edge).isAxisAligned` (`IsAxisAligned`): a line through the ends' centres (or their
 * table columns) is horizontal or vertical, within `AXIS_ALIGNMENT_TOLERANCE`.
 */
export function isAxisAligned(edge: Edge): boolean {
  if (hasTableColumn(edge)) return tableEdgeIsAxisAligned(edge);
  const from = placedTopLeft(edge.from);
  const to = placedTopLeft(edge.to);
  if (
    precisionCompare(
      from.y + edge.from.height / 2,
      to.y + edge.to.height / 2,
      AXIS_ALIGNMENT_TOLERANCE
    ) === 0
  ) {
    return true;
  }
  return (
    precisionCompare(
      from.x + edge.from.width / 2,
      to.x + edge.to.width / 2,
      AXIS_ALIGNMENT_TOLERANCE
    ) === 0
  );
}

/** Go's `(*Node).HasLeakyEdge`: a container with a descendant whose edge leaves it. */
export function hasLeakyEdge(node: Node): boolean {
  if (!node.isContainer) return false;
  let leaky = false;
  dfsWalk(node, (descendant) => {
    if (descendant === node) return false;
    for (const e of descendant.edges) {
      if (!isDescendantOf(adjacent(descendant, e), node)) {
        leaky = true;
        return true;
      }
    }
    return false;
  });
  return leaky;
}

/**
 * Go's `(*Node).orthogonalDistanceTo` (`OrthogonalDistanceTo`), for nodes diagonal from each
 * other: the gaps between their boxes along x and along y, 0 where they overlap.
 */
export function orthogonalDistanceTo(nodeA: Node, nodeB: Node): { x: number; y: number } {
  const a = placedTopLeft(nodeA);
  const b = placedTopLeft(nodeB);
  const rightA = a.x + nodeA.width;
  const bottomA = a.y + nodeA.height;
  const rightB = b.x + nodeB.width;
  const bottomB = b.y + nodeB.height;
  const x = a.x < b.x ? Math.max(0, b.x - rightA) : Math.max(0, a.x - rightB);
  const y = a.y < b.y ? Math.max(0, b.y - bottomA) : Math.max(0, a.y - bottomB);
  return { x, y };
}

/** Go's `(*Node).spillsOutOf` (`SpillsOutOf`): a corner inside `container` and one outside. */
export function spillsOutOf(node: Node, container: Node): boolean {
  const t = placedTopLeft(node);
  const corners = [
    t,
    newPoint(t.x + node.width, t.y),
    newPoint(t.x + node.width, t.y + node.height),
    newPoint(t.x, t.y + node.height),
  ];
  let hasInside = false;
  let hasOutside = false;
  for (const corner of corners) {
    if (containsPointOnBox(container, corner)) hasInside = true;
    else hasOutside = true;
  }
  return hasInside && hasOutside;
}

/**
 * Go's `(*Sequence).findAbductedNodeByEdge` (`AbductedNodeByEdge`): the step that `edge` was
 * abducted from to the sequence's vessel.
 */
export function abductedNodeByEdge(sequence: Sequence, edge: Edge): Node | undefined {
  for (const ea of sequence.edgeAbductions) {
    if (edge !== ea.edge) continue;
    if (ea.currentFrom === sequence.vessel) return ea.originallyFrom;
    if (ea.currentTo === sequence.vessel) return ea.originallyTo;
  }
  return undefined;
}

/** Go's `(*Graph).ClusterRDFSOrder`: the cluster vessels in reverse depth-first container order. */
export function clusterRdfsOrder(graph: Graph): Node[] {
  const order: Node[] = [];
  const containers: (Node | undefined)[] = [...containerRdfsOrderUnbounded(graph, undefined)];
  containers.push(undefined);
  for (const container of containers) {
    for (const child of graph.containers.get(container) ?? []) {
      if (child.isClusterVessel) order.push(child);
    }
  }
  return order;
}
