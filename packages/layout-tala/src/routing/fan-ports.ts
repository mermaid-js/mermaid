// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/routing/fan_ports.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/routing/fan_ports.go (d2 411e9ce52):
// `orderHierarchyFanPorts`. In an isolated two-rank fan, one-bend routes leaving the same side
// can share a port, and an adjacent-pair swap can miss crossings when an edge on a shared port
// sits between the two that cross. This reassigns the existing port slots by bend distance in
// one sort, keeping both endpoint boxes and each destination port fixed.

import { isVertical } from '../geo/orientation-methods.ts';
import type { Orientation } from '../geo/orientation.ts';
import type { Point } from '../geo/point.ts';
import { hasTableColumn } from '../layoutgraph/edge-arrows.ts';
import type { Edge } from '../layoutgraph/edge.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { adjacent } from '../layoutgraph/node-geometry.ts';
import type { Node } from '../layoutgraph/node.ts';
import { arrowheadTo } from '../layoutgraph/node-placement-access.ts';
import { stableSortRouteValues } from './route-stage-guard.ts';
import type { RouteWorkGuard } from './route-stage-guard.ts';
import { pointsAt } from './swap-ports-points.ts';

/** The coordinates of one side of the hub: along it, and the extent of a node along it. */
interface Side {
  readonly along: (point: Point) => number;
  readonly extent: (node: Node) => number;
  readonly vertical: boolean;
}

function sideOf(side: Orientation): Side {
  // Along this side of the hub: x for a port on the top or bottom, y on the left or right.
  const vertical = isVertical(side);
  return {
    along: (point) => (vertical ? point.x : point.y),
    extent: (node) => (vertical ? node.width : node.height),
    vertical,
  };
}

function isPlainLeafEdge(n: Node, edge: Edge, leaf: Node): boolean {
  const first = n.edges[0] as Edge;
  return !(
    leaf.edges.length !== 1 ||
    leaf.hierarchy !== n.hierarchy ||
    edge.isCurve ||
    hasTableColumn(edge) ||
    edge.label !== undefined ||
    edge.sourceArrowheadLabel !== undefined ||
    edge.targetArrowheadLabel !== undefined ||
    arrowheadTo(edge, n) !== arrowheadTo(first, n)
  );
}

/**
 * Whether every leaf lies beyond the same end of the hub's strip: `true` beyond its far end,
 * `false` before its near end, `undefined` when the fan does not qualify.
 */
function leavesDirection(n: Node, s: Side): boolean | undefined {
  const topLeft = n.topLeft as Point;
  const lo = s.along(topLeft);
  const hi = s.along(topLeft) + s.extent(n);
  let positive = false;
  for (const [i, edge] of n.edges.entries()) {
    const leaf = adjacent(n, edge);
    if (!isPlainLeafEdge(n, edge, leaf)) return undefined;
    // Only adjust the strip occupied by the hub. Every other box is beyond the same end of
    // this strip, so the changed routes stay clear.
    const leafTopLeft = leaf.topLeft as Point;
    const ahead = s.along(leafTopLeft) > hi;
    const behind = s.along(leafTopLeft) + s.extent(leaf) < lo;
    if ((!ahead && !behind) || (i > 0 && ahead !== positive)) return undefined;
    positive = ahead;
  }
  return positive;
}

/** The port slots of `edges`, along the side, or `undefined` when a route does not qualify. */
function portSlots(
  n: Node,
  s: Side,
  edges: readonly Edge[],
  positive: boolean
): number[] | undefined {
  const ports: number[] = [];
  let face = 0;
  for (const [i, edge] of edges.entries()) {
    if (edge.points.length !== 3) return undefined;
    const [p, bend, end] = pointsAt(edge, n);
    // Curved boundaries can have exits at different distances from the center. A common face
    // keeps every reassigned port on the hub.
    const normal = s.vertical ? p.y : p.x;
    if (i > 0 && normal !== face) return undefined;
    face = normal;
    if (
      s.along(bend) !== s.along(p) ||
      s.along(end) > s.along(p) !== positive ||
      s.along(end) === s.along(p) ||
      (s.vertical && end.y !== bend.y) ||
      (!s.vertical && end.x !== bend.x)
    ) {
      return undefined;
    }
    ports.push(s.along(p));
  }
  return ports;
}

/** Go's `orderHierarchyFanPorts`: says whether a port moved. */
export function orderHierarchyFanPorts(
  n: Node,
  side: Orientation,
  edges: Edge[],
  guard: RouteWorkGuard
): boolean {
  const graph = n.graph as Graph;
  if (
    n.hierarchy === undefined ||
    edges.length < 2 ||
    graph.edges.length !== n.edges.length ||
    graph.nodes.length !== n.edges.length + 1
  ) {
    return false;
  }
  guard.add(n.edges.length + edges.length);
  const s = sideOf(side);
  const positive = leavesDirection(n, s);
  if (positive === undefined) return false;
  const ports = portSlots(n, s, edges, positive);
  if (ports === undefined) return false;
  // The caller sorted the ports in increasing side coordinate. A route which extends farther
  // must leave farther away from the target rank.
  const distance = (edge: Edge): number => {
    const [p, bend] = pointsAt(edge, n);
    return Math.abs(bend.x - p.x) + Math.abs(bend.y - p.y);
  };
  stableSortRouteValues(
    edges,
    (a, b) => (positive ? distance(a) > distance(b) : distance(a) < distance(b)),
    guard
  );
  let changed = false;
  for (const [i, edge] of edges.entries()) {
    const [p, bend] = pointsAt(edge, n);
    const port = ports[i] as number;
    changed = changed || s.along(p) !== port;
    if (s.vertical) {
      p.x = port;
      bend.x = port;
    } else {
      p.y = port;
      bend.y = port;
    }
  }
  return changed;
}
