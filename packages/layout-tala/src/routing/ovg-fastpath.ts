// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/routing/ovg_fastpath.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/routing/ovg_fastpath.go (d2 411e9ce52): the
// counted predicates of the OVG build. Each evaluates a candidate without the guard and
// returns the steps Go's stepped loop (ovg_stepped_test.go) charges for it, which the caller
// charges with one `stepN` before any change. The loops that use them are in
// ovg-fastpath-loops.ts.

import { Orientation } from '../geo/orientation.ts';
import type { Point } from '../geo/point.ts';
import type { Node } from '../layoutgraph/node.ts';
import { isPointNear } from '../layoutgraph/node-routing.ts';
import { MIN_PORT_CLEARANCE, MIN_ROUTE_NODE_CLEARANCE } from '../layoutgraph/geometry-policy.ts';
import { bothBeyond, orderedSides, passesThrough } from '../layoutgraph/node-geometry.ts';
import type { Sides } from '../layoutgraph/node-geometry.ts';
import type { Sequence } from '../layoutgraph/sequence.ts';
import type { OVG } from './ovg.ts';
import { nonNilEquals } from './ovg-edge.ts';
import type { OVGPortIndex } from './ovg-index.ts';
import { hasDirection, ORIENTATIONS, portOwners } from './ovg-node.ts';
import type { OVGNode, OVGPortMetadata } from './ovg-node.ts';
import { ancestryParent } from '../layoutgraph/graph-walk.ts';

/**
 * Go's `coordinateWithinCounted`: whether a sorted list holds a value within `distance` of
 * `coordinate`, by lower-bound search, with one step per iteration.
 */
export function coordinateWithinCounted(
  sortedValues: readonly number[] | undefined,
  coordinate: number,
  distance: number
): [boolean, number] {
  const values = sortedValues ?? [];
  let low = 0;
  let high = values.length;
  const threshold = coordinate - distance;
  let units = 0;
  while (low < high) {
    units++;
    const mid = (low + high) >>> 1;
    if ((values[mid] as number) < threshold) low = mid + 1;
    else high = mid;
  }
  return [low < values.length && (values[low] as number) <= coordinate + distance, units];
}

/**
 * Go's `ovgSegmentBox`: the box `passesThrough` derives from a node, so that its rejection
 * test runs without the call. An unplaced node or a NaN side never meets a segment
 * (`undefined`).
 */
export type OVGSegmentBox = Sides | undefined;

/** Go's `newOVGSegmentBox`. */
export function newOVGSegmentBox(node: Node): OVGSegmentBox {
  return node.topLeft === undefined ? undefined : orderedSides(node, node.topLeft);
}

/** Go's `newOVGSegmentBoxes`. */
export function newOVGSegmentBoxes(nodes: readonly Node[]): OVGSegmentBox[] {
  return nodes.map(newOVGSegmentBox);
}

/** Go's `(*ovgSegmentBox).passesThrough`: `passesThrough` for the box's node. */
export function boxPassesThrough(box: OVGSegmentBox, node: Node, p1: Point, p2: Point): boolean {
  if (box === undefined) return false;
  if (bothBeyond(p1.x, p2.x, box.left, box.right)) return false;
  if (bothBeyond(p1.y, p2.y, box.top, box.bottom)) return false;
  return passesThrough(node, p1, p2);
}

export interface PortViewPort {
  readonly point: Point;
  readonly x: number;
  readonly y: number;
  readonly hBlockers: readonly Node[];
  readonly vBlockers: readonly Node[];
  readonly hBoxes: readonly OVGSegmentBox[];
  readonly vBoxes: readonly OVGSegmentBox[];
}

export interface PortViewOwner {
  readonly node: Node;
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
  readonly invisible: boolean;
  readonly sequence: Sequence | undefined;
  readonly ports: readonly PortViewPort[];
}

/**
 * Go's `ovgPortView`: per index owner, its ports (in `ovg.ports` order) with the blockers of
 * both port axes. Valid while neither the ports nor the graph geometry change.
 */
export interface OVGPortView {
  readonly owners: readonly PortViewOwner[];
}

/** Go's `newOVGPortView`. */
export function newOVGPortView(ovg: OVG, index: OVGPortIndex): OVGPortView {
  const hBoxes = new Map<number, OVGSegmentBox[]>();
  const vBoxes = new Map<number, OVGSegmentBox[]>();
  const boxesFor = (
    cache: Map<number, OVGSegmentBox[]>,
    coordinate: number,
    blockers: readonly Node[]
  ) => {
    let boxes = cache.get(coordinate);
    if (boxes === undefined) {
      boxes = newOVGSegmentBoxes(blockers);
      cache.set(coordinate, boxes);
    }
    return boxes;
  };
  const owners = index.owners.map((owner): PortViewOwner => {
    const ports = (ovg.ports.get(owner) ?? []).map((port): PortViewPort => {
      const hBlockers = index.horizontalBlockers.get(port.point.y) ?? [];
      const vBlockers = index.verticalBlockers.get(port.point.x) ?? [];
      return {
        point: port.point,
        x: port.point.x,
        y: port.point.y,
        hBlockers,
        vBlockers,
        hBoxes: boxesFor(hBoxes, port.point.y, hBlockers),
        vBoxes: boxesFor(vBoxes, port.point.x, vBlockers),
      };
    });
    const t = owner.topLeft as Point;
    return {
      node: owner,
      left: t.x,
      right: t.x + owner.width,
      top: t.y,
      bottom: t.y + owner.height,
      invisible: owner.isInvisible,
      sequence: owner.sequence,
      ports,
    };
  });
  return { owners };
}

/**
 * Go's `ovgAlignedOwners`: the owners of two ascending index lists, merged, each once, with
 * the steps `next` charges.
 */
class AlignedOwners {
  private ix = 0;
  private iy = 0;
  units = 0;

  constructor(
    private readonly byX: readonly number[],
    private readonly byY: readonly number[]
  ) {}

  /** Go's `next`: the next owner index, or `undefined` when both lists are used up. */
  next(): number | undefined {
    const { byX, byY } = this;
    this.units++;
    const x = byX[this.ix];
    const y = byY[this.iy];
    if (x === undefined && y === undefined) return undefined;
    const owner = y === undefined || (x !== undefined && x < y) ? (x as number) : y;
    while (byX[this.ix] === owner) {
      this.units++;
      this.ix++;
    }
    while (byY[this.iy] === owner) {
      this.units++;
      this.iy++;
    }
    return owner;
  }
}

/**
 * Go's `(*ovgPortView).unobstructedCounted`: `hasUnobstructedLineToPorts` for a point whose
 * aligned owners are `byX` and `byY` (ascending owner indexes), without the guard. The point
 * passes when it sees a port of `numNodes` distinct owners on its lines, or when no owner is
 * aligned with it at all.
 */
export function unobstructedCounted(
  view: OVGPortView,
  point: Point,
  byX: readonly number[] | undefined,
  byY: readonly number[] | undefined,
  numNodes: number
): [boolean, number] {
  const aligned = new AlignedOwners(byX ?? [], byY ?? []);
  let units = 0;
  let distinct = 0;
  for (let owner = aligned.next(); owner !== undefined; owner = aligned.next()) {
    const [seen, more] = seesOwner(view.owners[owner] as PortViewOwner, point);
    units += more;
    if (seen && ++distinct === numNodes) return [true, units + aligned.units];
  }
  const hasAlignedPort = (byX?.length ?? 0) > 0 || (byY?.length ?? 0) > 0;
  return [!hasAlignedPort, units + aligned.units];
}

/** Whether a port takes no part in the point's view: off its lines, or on its owner's side. */
function offView(port: PortViewPort, owner: PortViewOwner, px: number, py: number): boolean {
  if (port.x !== px && port.y !== py) return true;
  if (port.x === px && (port.x === owner.left || port.x === owner.right)) return true;
  return port.y === py && (port.y === owner.top || port.y === owner.bottom);
}

/** Whether a node blocks the segment from the port to the point, and the steps it took. */
function blockedCounted(port: PortViewPort, owner: PortViewOwner, point: Point): [boolean, number] {
  const vertical = port.x === point.x;
  const blockers = vertical ? port.vBlockers : port.hBlockers;
  const boxes = vertical ? port.vBoxes : port.hBoxes;
  let units = 0;
  for (let b = 0; b < blockers.length; b++) {
    units++;
    const other = blockers[b] as Node;
    if (owner.node === other || owner.invisible) continue;
    if (owner.sequence !== undefined && owner.sequence === other.sequence) continue;
    if (boxPassesThrough(boxes[b], other, port.point, point)) return [true, units];
  }
  return [false, units];
}

/** The port loop of `unobstructedCounted`: whether the point sees one of the owner's ports. */
function seesOwner(owner: PortViewOwner, point: Point): [boolean, number] {
  let units = 0;
  for (const port of owner.ports) {
    units++;
    if (offView(port, owner, point.x, point.y)) continue;
    const [blocked, more] = blockedCounted(port, owner, point);
    units += more;
    if (!blocked) return [true, units];
  }
  return [false, units];
}

/** Go's `ovgCandidateRow`: the port-index entries of one intersection row (y). */
export interface CandidateRow {
  readonly xs: readonly number[] | undefined;
  readonly owners: readonly number[] | undefined;
}

/** Go's `ovgCandidateColumn`: those of one column (x), with the nodes near it. */
export interface CandidateColumn {
  readonly x: number;
  readonly ys: readonly number[] | undefined;
  readonly owners: readonly number[] | undefined;
  readonly nearNodes: readonly Node[] | undefined;
}

/**
 * Go's `evaluateIntersectionCandidate`: whether the candidate (column.x, py) is added, and the
 * steps the stepped loop charges before adding it: too close to a port line, near a node, or
 * without a clear line to ports of two owners.
 */
export function evaluateIntersectionCandidate(
  column: CandidateColumn,
  row: CandidateRow,
  py: number,
  view: OVGPortView
): [boolean, number] {
  const px = column.x;
  let [tooClose, units] = coordinateWithinCounted(row.xs, px, MIN_PORT_CLEARANCE);
  if (!tooClose) {
    let more: number;
    [tooClose, more] = coordinateWithinCounted(column.ys, py, MIN_PORT_CLEARANCE);
    units += more;
  }
  if (tooClose) return [false, units];
  // The candidate's own step, then the proximity index's.
  units += 2;
  const candidate = { x: px, y: py };
  for (const node of column.nearNodes ?? []) {
    units++;
    if (isPointNear(node, candidate)) return [false, units];
  }
  const [unobstructed, more] = unobstructedCounted(view, candidate, column.owners, row.owners, 2);
  return [unobstructed, units + more];
}

/** Go's `isDescendantOfCounted`: the guard's `isDescendantOf` with its step count. */
export function isDescendantOfCounted(
  descendant: Node | undefined,
  ancestor: Node | undefined
): [boolean, number] {
  let units = 0;
  for (let current = descendant; ; ) {
    units++;
    if (ancestor === current) return [true, units];
    if (current === undefined) return [false, units];
    const parent = ancestryParent(current);
    if (parent === undefined) return [ancestor === undefined, units];
    current = parent;
  }
}

/**
 * Go's `ovgNearScan`: `pointNearGraphNode` without the guard. A point outside the union of
 * the near boxes is near no node, and the scan would have visited them all.
 */
export interface OVGNearScan {
  readonly nodes: readonly Node[];
  readonly bounded: boolean;
  readonly minX: number;
  readonly maxX: number;
  readonly minY: number;
  readonly maxY: number;
}

/** Go's `newOVGNearScan`. */
export function newOVGNearScan(nodes: readonly Node[]): OVGNearScan {
  // With no node, the bounds stay empty (1 > 0): no point is near.
  let bounds: Sides | undefined;
  for (const node of nodes) {
    if (node.isContainer) continue;
    if (node.topLeft === undefined)
      return { nodes, bounded: false, minX: 1, maxX: 0, minY: 1, maxY: 0 };
    const near = nearBox(node.topLeft, node);
    if (!(near.left <= near.right && near.top <= near.bottom)) continue;
    bounds = bounds === undefined ? near : union(bounds, near);
  }
  const { left, right, top, bottom } = bounds ?? { left: 1, right: 0, top: 1, bottom: 0 };
  return { nodes, bounded: true, minX: left, maxX: right, minY: top, maxY: bottom };
}

/** The box `isPointNear` accepts points in: the node's, grown by the route clearance. */
function nearBox(t: Point, node: Node): Sides {
  return {
    left: t.x - MIN_ROUTE_NODE_CLEARANCE,
    right: t.x + node.width + MIN_ROUTE_NODE_CLEARANCE,
    top: t.y - MIN_ROUTE_NODE_CLEARANCE,
    bottom: t.y + node.height + MIN_ROUTE_NODE_CLEARANCE,
  };
}

/** The union of two boxes, compared as Go does (`<` and `>`, so a NaN never wins). */
function union(a: Sides, b: Sides): Sides {
  return {
    left: b.left < a.left ? b.left : a.left,
    right: b.right > a.right ? b.right : a.right,
    top: b.top < a.top ? b.top : a.top,
    bottom: b.bottom > a.bottom ? b.bottom : a.bottom,
  };
}

/** Go's `(*ovgNearScan).nearCounted`. */
export function nearCounted(scan: OVGNearScan, point: Point): [boolean, number] {
  if (
    scan.bounded &&
    !(scan.minX <= point.x && point.x <= scan.maxX && scan.minY <= point.y && point.y <= scan.maxY)
  ) {
    return [false, scan.nodes.length];
  }
  let units = 0;
  for (const node of scan.nodes) {
    units++;
    // Visibility nodes may lie on container boundaries.
    if (node.isContainer) continue;
    if (isPointNear(node, point)) return [true, units];
  }
  return [false, units];
}

/** Whether the segment p1 to p2 leaves a port of `direction` outward along its axis. */
function allowsPortExit(p1: Point, p2: Point, direction: Orientation): boolean {
  if (direction === Orientation.Top) return p1.x === p2.x && p1.y > p2.y;
  if (direction === Orientation.Bottom) return p1.x === p2.x && p1.y < p2.y;
  if (direction === Orientation.Left) return p1.y === p2.y && p1.x > p2.x;
  if (direction === Orientation.Right) return p1.y === p2.y && p1.x < p2.x;
  return false;
}

/** The boxes a ray from a port is tested against, with their ports and segment boxes. */
export interface RayRects {
  readonly rects: readonly Node[];
  readonly rectPorts: readonly (readonly OVGNode[] | undefined)[];
  readonly rectBoxes: readonly OVGSegmentBox[];
}

/**
 * Go's `rayBlockedCounted`: whether a box blocks the segment from a port of `owner` (p1) to
 * p2, taking the boxes in order; a box whose own port is an end lets the segment out, and a
 * container of the owner does not block.
 */
export function rayBlockedCounted(
  owner: Node,
  p1: Point,
  p2: Point,
  direction: Orientation,
  { rects, rectPorts, rectBoxes }: RayRects
): [boolean, number] {
  const allowsPort = allowsPortExit(p1, p2, direction);
  let units = 0;
  for (let k = 0; k < rects.length; k++) {
    units++;
    const rectangle = rects[k] as Node;
    const [exempt, scanned] = allowsPort ? endIsPortCounted(rectPorts[k], p1, p2) : [false, 0];
    units += scanned;
    if (exempt || !boxPassesThrough(rectBoxes[k], rectangle, p1, p2)) continue;
    // A container of the owner does not block.
    const [descendant, more] = rectangle.isContainer
      ? isDescendantOfCounted(owner, rectangle)
      : [false, 0];
    units += more;
    if (!descendant) return [true, units];
  }
  return [false, units];
}

/** Whether `p1` or `p2` is one of `ports`, with one step per port compared. */
function endIsPortCounted(
  ports: readonly OVGNode[] | undefined,
  p1: Point,
  p2: Point
): [boolean, number] {
  let units = 0;
  for (const port of ports ?? []) {
    units++;
    if (nonNilEquals(port.point, p1) || nonNilEquals(port.point, p2)) return [true, units];
  }
  return [false, units];
}

/** Go's `passesThroughAllowingPortsCounted`: as rayBlockedCounted's test, for one box. */
export function passesThroughAllowingPortsCounted(
  node: Node,
  box: OVGSegmentBox,
  p1: Point,
  p2: Point,
  direction: Orientation,
  ports: readonly OVGNode[] | undefined
): [boolean, number] {
  if (ports === undefined || ports.length === 0) {
    return [boxPassesThrough(box, node, p1, p2), 0];
  }
  let units = 0;
  if (allowsPortExit(p1, p2, direction)) {
    for (const port of ports) {
      units++;
      if (nonNilEquals(port.point, p1) || nonNilEquals(port.point, p2)) return [false, units];
    }
  }
  return [boxPassesThrough(box, node, p1, p2), units];
}

/**
 * Go's `segmentPassesThroughCounted`: the segment from `from` to `to` passes through `rectangle` for
 * every direction in which `from` is its port (`NONE` when none), stopping at the first that
 * does not.
 */
export function segmentPassesThroughCounted(
  from: OVGNode,
  to: OVGNode,
  rectangle: Node,
  box: OVGSegmentBox,
  ports: readonly OVGNode[] | undefined
): [boolean, number] {
  const directions = portOwners(from).get(rectangle)?.directions ?? 0;
  if (directions === 0) {
    return passesThroughAllowingPortsCounted(
      rectangle,
      box,
      from.point,
      to.point,
      Orientation.NONE,
      ports
    );
  }
  let units = 0;
  for (const direction of ORIENTATIONS) {
    if (!hasDirection(directions, direction)) continue;
    const [passes, more] = passesThroughAllowingPortsCounted(
      rectangle,
      box,
      from.point,
      to.point,
      direction,
      ports
    );
    units += more;
    if (!passes) return [false, units];
  }
  return [true, units];
}

/**
 * Go's `isMisdirectedPortPairCounted`: two ports of different, unnested owners that face away
 * from each other along the line. Like Go, it walks the owner maps in their order.
 */
export function isMisdirectedPortPairCounted(
  first: OVGNode,
  second: OVGNode,
  isHorizontal: boolean
): [boolean, number] {
  const firstOwners = portOwners(first);
  const secondOwners = portOwners(second);
  if (firstOwners.size === 0 || secondOwners.size === 0) return [false, 0];
  let units = 0;
  for (const firstOwner of firstOwners) {
    units++;
    for (const secondOwner of secondOwners) {
      const [connects, more] = pairConnectsCounted(firstOwner, secondOwner, isHorizontal);
      units += more;
      if (connects) return [false, units];
    }
  }
  return [true, units];
}

/**
 * One owner pair of `isMisdirectedPortPairCounted`: whether it lets the ports connect (one
 * owner, ports that face each other, or nested owners), with its steps.
 */
function pairConnectsCounted(
  [firstOwner, firstMetadata]: [Node, OVGPortMetadata],
  [secondOwner, secondMetadata]: [Node, OVGPortMetadata],
  isHorizontal: boolean
): [boolean, number] {
  if (firstOwner === secondOwner) return [true, 1];
  const [towards, away] = isHorizontal
    ? [Orientation.Right, Orientation.Left]
    : [Orientation.Bottom, Orientation.Top];
  const correct =
    hasDirection(firstMetadata.directions, towards) &&
    hasDirection(secondMetadata.directions, away);
  const [firstBelowSecond, more] = isDescendantOfCounted(firstOwner, secondOwner);
  const [secondBelowFirst, more2] = isDescendantOfCounted(secondOwner, firstOwner);
  return [correct || firstBelowSecond || secondBelowFirst, 1 + more + more2];
}
