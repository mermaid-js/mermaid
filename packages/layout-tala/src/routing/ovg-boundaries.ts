// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/routing/ovg.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/routing/ovg.go (d2 411e9ce52): the rings of
// points around the OVG, `addNewBoundaryLayers`, `addCornerNodes` and
// `createPortsConnectionsToBoundaries`.

import { newPoint } from '../geo/point.ts';
import type { Point } from '../geo/point.ts';
import { Orientation } from '../geo/orientation.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import type { Node } from '../layoutgraph/node.ts';
import { MIN_PORT_CLEARANCE } from '../layoutgraph/geometry-policy.ts';
import type { OVG } from './ovg.ts';
import { anyDirection, portDirectionsFor } from './ovg-node.ts';
import type { OVGNode } from './ovg-node.ts';
import type { OVGBuildGuard } from './ovg-resource.ts';
import { EXTRA_INTERESTING_POINT_LAYERS, OVG_PADDING } from './tuning.ts';

/**
 * Go's `addNewBoundaryLayers`: three rings of points around the bounds `tl`-`br`, each point
 * in line with a point on the bounds, so that routes can go round the drawing.
 */
export function addNewBoundaryLayers(
  ovg: OVG,
  graph: Graph,
  tl: Point,
  br: Point,
  guard: OVGBuildGuard
): void {
  for (let i = 0.0; i < EXTRA_INTERESTING_POINT_LAYERS; i++) {
    guard.step();
    const pad = OVG_PADDING * (i + 1);
    // Go's range reads the slice once: the points added here are not visited.
    const nodes = [...ovg.nodes];
    for (const node of nodes) {
      guard.step();
      const point = ringPoint(node.point, tl, br, pad);
      if (point !== undefined && !guard.pointNearGraphNode(graph, point)) {
        guard.addPoint(ovg, point);
      }
    }
  }
}

/** The point `pad` out from a point on the bounds; the last side that matches wins, as in Go. */
function ringPoint(p: Point, tl: Point, br: Point, pad: number): Point | undefined {
  if (p.x === br.x) return newPoint(p.x + pad, p.y);
  if (p.x === tl.x) return newPoint(p.x - pad, p.y);
  if (p.y === br.y) return newPoint(p.x, p.y + pad);
  if (p.y === tl.y) return newPoint(p.x, p.y - pad);
  return undefined;
}

/** Go's `addCornerNodes`: the corners of the three rings. */
export function addCornerNodes(
  ovg: OVG,
  graph: Graph,
  tl: Point,
  br: Point,
  guard: OVGBuildGuard
): void {
  for (let i = 0.0; i < EXTRA_INTERESTING_POINT_LAYERS; i++) {
    guard.step();
    const pad = OVG_PADDING * (i + 1);
    const points = [
      newPoint(tl.x - pad, tl.y - pad),
      newPoint(br.x + pad, tl.y - pad),
      newPoint(br.x + pad, br.y + pad),
      newPoint(tl.x - pad, br.y + pad),
    ];
    for (const point of points) {
      if (!guard.pointNearGraphNode(graph, point)) guard.addPoint(ovg, point);
    }
  }
}

/**
 * Go's `createPortsConnectionsToBoundaries`: for an owner whose ports reach no ring, a point
 * one port clearance out from each port, and ring points in line with it, which may become
 * OVG edges if nothing stands between them.
 */
export function createPortsConnectionsToBoundaries(
  ovg: OVG,
  owner: Node,
  ports: readonly OVGNode[],
  tl: Point,
  br: Point,
  guard: OVGBuildGuard
): void {
  const seenPorts = new Set<OVGNode>();
  for (const port of ports) {
    guard.step();
    if (seenPorts.has(port)) continue;
    seenPorts.add(port);
    anyDirection(portDirectionsFor(port, owner), (portDirection) => {
      guard.step();
      const newPointAt = clearancePoint(port.point, portDirection);
      if (newPointAt === undefined) return false;
      const newNode = guard.addPoint(ovg, newPointAt);
      for (let i = 1; i < EXTRA_INTERESTING_POINT_LAYERS + 1; i++) {
        guard.step();
        addRingPoints(ovg, newNode.point, portDirection, { tl, br }, OVG_PADDING * i, guard);
      }
      return false;
    });
  }
}

function clearancePoint(port: Point, direction: Orientation): Point | undefined {
  if (direction === Orientation.Top) return newPoint(port.x, port.y - MIN_PORT_CLEARANCE);
  if (direction === Orientation.Bottom) return newPoint(port.x, port.y + MIN_PORT_CLEARANCE);
  if (direction === Orientation.Left) return newPoint(port.x - MIN_PORT_CLEARANCE, port.y);
  if (direction === Orientation.Right) return newPoint(port.x + MIN_PORT_CLEARANCE, port.y);
  return undefined;
}

/** The OVG's bounds, which the rings are padded out from. */
interface Bounds {
  readonly tl: Point;
  readonly br: Point;
}

/** The two ring points in line with a padded port: on the sides it does not face. */
function addRingPoints(
  ovg: OVG,
  at: Point,
  direction: Orientation,
  { tl, br }: Bounds,
  pad: number,
  guard: OVGBuildGuard
): void {
  if (direction === Orientation.Top || direction === Orientation.Bottom) {
    guard.addPoint(ovg, newPoint(tl.x - pad, at.y));
    guard.addPoint(ovg, newPoint(br.x + pad, at.y));
  } else if (direction === Orientation.Left || direction === Orientation.Right) {
    guard.addPoint(ovg, newPoint(at.x, tl.y - pad));
    guard.addPoint(ovg, newPoint(at.x, br.y + pad));
  }
}
