// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/routing/ovg_fastpath.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/routing/ovg_fastpath.go (d2 411e9ce52): the
// build loops that use the counted predicates, `addIntersectionCandidates`,
// `addPortConnectionNodesAtBoundaries`, `ovgLineView` and `connectNodesOnSameLine`. Each
// charges a candidate's steps with one `stepN` before it changes the OVG, as Go does.
//
// Go evaluates large intersection sweeps on several goroutines into a table and then charges
// and adds them in candidate order; the result is the sequential loop's, which is the only
// one here.

import { newPoint } from '../geo/point.ts';
import type { Point } from '../geo/point.ts';
import { Orientation } from '../geo/orientation.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import type { Node } from '../layoutgraph/node.ts';
import { containsPointOnBox } from '../layoutgraph/node-routing.ts';
import type { OVG } from './ovg.ts';
import {
  evaluateIntersectionCandidate,
  isMisdirectedPortPairCounted,
  nearCounted,
  newOVGNearScan,
  newOVGPortView,
  newOVGSegmentBox,
  newOVGSegmentBoxes,
  rayBlockedCounted,
  segmentPassesThroughCounted,
} from './ovg-fastpath.ts';
import type {
  CandidateColumn,
  CandidateRow,
  OVGNearScan,
  OVGSegmentBox,
  RayRects,
} from './ovg-fastpath.ts';
import type { OVGPointProximityIndex, OVGPortIndex } from './ovg-index.ts';
import { sortSliceExact } from './ovg-lines.ts';
import { hasDirection, newOVGNode, ORIENTATIONS, portDirectionsFor } from './ovg-node.ts';
import type { OVGNode } from './ovg-node.ts';
import { createPortsConnectionsToBoundaries } from './ovg-boundaries.ts';
import type { OVGBuildGuard } from './ovg-resource.ts';
import { EXTRA_INTERESTING_POINT_LAYERS, OVG_PADDING } from './tuning.ts';

/**
 * Go's `addIntersectionCandidates`: the candidate loop of `addIntersections`. A candidate
 * (x, y) of the grid is added when it is not too close to a port line, not near a node, and
 * sees ports of two owners.
 */
export function addIntersectionCandidates(
  ovg: OVG,
  xOrder: readonly number[],
  yOrder: readonly number[],
  portIndex: OVGPortIndex,
  proximityIndex: OVGPointProximityIndex,
  guard: OVGBuildGuard
): void {
  const view = newOVGPortView(ovg, portIndex);
  const rows = yOrder.map(
    (py): CandidateRow => ({ xs: portIndex.xByY.get(py), owners: portIndex.ownersByY.get(py) })
  );
  for (const px of xOrder) {
    const column: CandidateColumn = {
      x: px,
      ys: portIndex.yByX.get(px),
      owners: portIndex.ownersByX.get(px),
      nearNodes: proximityIndex.byX.get(px),
    };
    for (let j = 0; j < yOrder.length; j++) {
      const py = yOrder[j] as number;
      const [add, units] = evaluateIntersectionCandidate(column, rows[j] as CandidateRow, py, view);
      guard.stepN(units);
      if (add) guard.addNode(ovg, newOVGNode(newPoint(px, py)));
    }
  }
}

/** The directions a port's metadata serves, in Go's `portDirectionSet.any` order. */
function directionsOf(directions: number): Orientation[] {
  if (directions === 0) return [Orientation.NONE];
  return ORIENTATIONS.filter((d) => hasDirection(directions, d));
}

/** What one ring sweep of `addPortConnectionNodesAtBoundaries` tests against. */
interface BoundaryScan extends RayRects {
  readonly ovg: OVG;
  readonly near: OVGNearScan;
  readonly tl: Point;
  readonly br: Point;
  readonly guard: OVGBuildGuard;
}

/**
 * Go's `addPortConnectionNodesAtBoundaries`: for each port, points on the OVG's outer rings
 * that it can reach straight. An owner none of whose ports reaches a ring gets padded ports
 * and ring points instead (`createPortsConnectionsToBoundaries`).
 */
export function addPortConnectionNodesAtBoundaries(
  ovg: OVG,
  graph: Graph,
  tl: Point,
  br: Point,
  guard: OVGBuildGuard
): void {
  const rects = ovg.nodesInsideBoundingBox;
  const scan: BoundaryScan = {
    ovg,
    rects,
    rectPorts: rects.map((rectangle) => ovg.ports.get(rectangle)),
    rectBoxes: newOVGSegmentBoxes(rects),
    near: newOVGNearScan(graph.nodes),
    tl,
    br,
    guard,
  };
  for (let i = 0.0; i < EXTRA_INTERESTING_POINT_LAYERS; i++) {
    guard.step();
    // Go's map order; any order adds the same points.
    for (const [node, ports] of ovg.ports) {
      guard.step();
      const added = reachRing(scan, node, ports, OVG_PADDING * (i + 1));
      if (!added) createPortsConnectionsToBoundaries(ovg, node, ports, tl, br, guard);
    }
  }
}

/** One owner on one ring: whether one of its ports reached a ring point. */
function reachRing(
  scan: BoundaryScan,
  node: Node,
  ports: readonly OVGNode[],
  pad: number
): boolean {
  const { tl, br, guard } = scan;
  let added = false;
  const seenPorts: OVGNode[] = [];
  for (const portNode of ports) {
    guard.step();
    if (seenPorts.includes(portNode)) continue;
    seenPorts.push(portNode);
    for (const direction of directionsOf(portDirectionsFor(portNode, node))) {
      guard.step();
      const { x, y } = portNode.point;
      const boundaryPoints = [
        newPoint(x, tl.y - pad),
        newPoint(x, br.y + pad),
        newPoint(tl.x - pad, y),
        newPoint(br.x + pad, y),
      ];
      for (const boundaryPoint of boundaryPoints) {
        if (reachBoundary(scan, node, portNode.point, boundaryPoint, direction)) added = true;
      }
    }
  }
  return added;
}

/** One boundary point of a port: charged, then added when the port reaches it. */
function reachBoundary(
  scan: BoundaryScan,
  node: Node,
  port: Point,
  boundaryPoint: Point,
  direction: Orientation
): boolean {
  const { ovg, guard } = scan;
  const [blocked, scanned] = rayBlockedCounted(node, port, boundaryPoint, direction, scan);
  const units = scanned + 1; // the boundary point's own step
  if (blocked) {
    guard.stepN(units);
    return false;
  }
  const [nearNode, more] = nearCounted(scan.near, boundaryPoint);
  guard.stepN(units + more);
  if (nearNode) return false;
  guard.addPoint(ovg, newPoint(boundaryPoint.x, boundaryPoint.y));
  return true;
}

export interface LineRect {
  readonly node: Node;
  readonly ports: readonly OVGNode[] | undefined;
  readonly box: OVGSegmentBox;
}

/**
 * Go's `ovgLineView`: for one `connectNodes`, the bounding-box nodes with their ports and
 * whether they are fixed overlaps, so each line scans them without map lookups.
 */
export interface OVGLineView {
  readonly rects: readonly LineRect[];
  readonly fixed: readonly boolean[];
}

/** Go's `newOVGLineView`. */
export function newOVGLineView(ovg: OVG, fixedOverlaps: ReadonlySet<Node>): OVGLineView {
  return {
    rects: ovg.nodesInsideBoundingBox.map((node) => ({
      node,
      ports: ovg.ports.get(node),
      box: newOVGSegmentBox(node),
    })),
    fixed: ovg.nodesInsideBoundingBox.map((node) => fixedOverlaps.has(node)),
  };
}

/** The boxes that the line at `linePosition` crosses, not counting fixed overlaps. */
function lineCandidates(
  view: OVGLineView,
  linePosition: number,
  isHorizontal: boolean
): LineRect[] {
  const candidates: LineRect[] = [];
  view.rects.forEach((rect, k) => {
    if (view.fixed[k] === true) return;
    const t = rect.node.topLeft as Point;
    const start = isHorizontal ? t.y : t.x;
    const size = isHorizontal ? rect.node.height : rect.node.width;
    if (start <= linePosition && start + size >= linePosition) candidates.push(rect);
  });
  return candidates;
}

/**
 * Go's `connectNodesOnSameLine`: joins consecutive nodes of one line unless a box blocks the
 * segment between them (a container holding either end, or a sequence step's own overlap,
 * does not block).
 */
export function connectNodesOnSameLine(
  ovg: OVG,
  nodes: OVGNode[],
  linePosition: number,
  isHorizontal: boolean,
  view: OVGLineView,
  guard: OVGBuildGuard
): void {
  const candidates = lineCandidates(view, linePosition, isHorizontal);
  guard.stepN(view.rects.length);
  guard.reserveSortWork(candidates.length);
  const along = (p: Point) => (isHorizontal ? p.x : p.y);
  sortSliceExact(
    candidates,
    (a, b) => along(a.node.topLeft as Point) < along(b.node.topLeft as Point)
  );
  guard.reserveSortWork(nodes.length);
  sortSliceExact(nodes, (a, b) => along(a.point) < along(b.point));
  let start = 0;
  for (let i = 0; i < nodes.length - 1; i++) {
    const node = nodes[i] as OVGNode;
    const closest = nodes[i + 1] as OVGNode;
    const [misdirected, scanned] = isMisdirectedPortPairCounted(node, closest, isHorizontal);
    if (misdirected) {
      guard.stepN(scanned + 1); // and the pair's own step
      continue;
    }
    const pair = { node, closest, isHorizontal, start };
    const [shouldConnect, units] = scanPair(candidates, pair);
    start = pair.start;
    guard.stepN(scanned + 1 + units);
    if (shouldConnect) guard.connect(ovg, node, closest);
  }
}

interface Pair {
  readonly node: OVGNode;
  readonly closest: OVGNode;
  readonly isHorizontal: boolean;
  /** Go's `startIntersectionSearchAt`, moved forward by the scan. */
  start: number;
}

/** The box scan of one pair in `connectNodesOnSameLine`: whether to connect, and its steps. */
function scanPair(candidates: readonly LineRect[], pair: Pair): [boolean, number] {
  const { node, closest, isHorizontal } = pair;
  let units = 0;
  for (let j = pair.start; j < candidates.length; j++) {
    units++;
    const { node: rectangle, box, ports } = candidates[j] as LineRect;
    const t = rectangle.topLeft as Point;
    // The boxes are sorted: none after this one reaches the pair.
    if ((isHorizontal ? t.x : t.y) > (isHorizontal ? closest.point.x : closest.point.y)) break;
    const [c1, more1] = segmentPassesThroughCounted(node, closest, rectangle, box, ports);
    const [c2, more2] = segmentPassesThroughCounted(closest, node, rectangle, box, ports);
    units += more1 + more2;
    if (!(c1 && c2)) {
      // The pair cleared this box, so later pairs (further along) need not test those before it.
      pair.start = j;
    } else if (blocksPair(rectangle, pair)) {
      return [false, units];
    }
  }
  return [true, units];
}

/**
 * Whether a box the segment passes through blocks it: not when it is a sequence step whose
 * top or bottom port the step before overlaps, nor a container holding either end.
 */
function blocksPair(rectangle: Node, { node, closest, isHorizontal }: Pair): boolean {
  const t = rectangle.topLeft as Point;
  const overlappedStep =
    rectangle.sequence !== undefined &&
    !isHorizontal &&
    (t.y === closest.point.y || t.y + rectangle.height === node.point.y);
  if (overlappedStep) return false;
  return !(
    rectangle.isContainer &&
    (containsPointOnBox(rectangle, node.point) || containsPointOnBox(rectangle, closest.point))
  );
}
