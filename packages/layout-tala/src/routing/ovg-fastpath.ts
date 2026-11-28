// Ported from d2 d2layouts/d2talalayout/internal/routing/ovg_fastpath.go (d2 411e9ce52): the
// counted predicates of the OVG build. Each evaluates a candidate without the guard and
// returns the steps Go's stepped loop (ovg_stepped_test.go) charges for it, which the caller
// charges with one `stepN` before any change. The loops that use them are in
// ovg-fastpath-loops.ts.

import { Orientation } from '../geo/orientation.ts';
import type { Point } from '../geo/point.ts';
import type { Node } from '../layoutgraph/node.ts';
import {
  isPointNear,
  MIN_PORT_CLEARANCE,
  MIN_ROUTE_NODE_CLEARANCE,
  passesThrough,
} from '../layoutgraph/node-routing.ts';
import type { Sequence } from '../layoutgraph/sequence.ts';
import type { OVG } from './ovg.ts';
import { nonNilEquals } from './ovg-edge.ts';
import type { OVGPortIndex } from './ovg-index.ts';
import { hasDirection, ORIENTATIONS, portOwners } from './ovg-node.ts';
import type { OVGNode } from './ovg-node.ts';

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
 * test runs without the call. An unplaced node or a NaN side never meets a segment.
 */
export interface OVGSegmentBox {
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
  readonly never: boolean;
}

const NEVER: OVGSegmentBox = { left: 0, right: 0, top: 0, bottom: 0, never: true };

/** Go's `newOVGSegmentBox`. */
export function newOVGSegmentBox(node: Node): OVGSegmentBox {
  if (node.topLeft === undefined) return NEVER;
  let left = node.topLeft.x;
  let right = node.topLeft.x + node.width;
  if (left > right) [left, right] = [right, left];
  let top = node.topLeft.y;
  let bottom = node.topLeft.y + node.height;
  if (top > bottom) [top, bottom] = [bottom, top];
  if ([left, right, top, bottom].some(Number.isNaN)) return NEVER;
  return { left, right, top, bottom, never: false };
}

/** Go's `newOVGSegmentBoxes`. */
export function newOVGSegmentBoxes(nodes: readonly Node[]): OVGSegmentBox[] {
  return nodes.map(newOVGSegmentBox);
}

/** Go's `(*ovgSegmentBox).passesThrough`: `passesThrough` for the box's node. */
export function boxPassesThrough(box: OVGSegmentBox, node: Node, p1: Point, p2: Point): boolean {
  if (box.never) return false;
  if (
    (p1.x < box.left && p2.x < box.left) ||
    (p1.x > box.right && p2.x > box.right) ||
    (p1.y < box.top && p2.y < box.top) ||
    (p1.y > box.bottom && p2.y > box.bottom)
  ) {
    return false;
  }
  return passesThrough(node, p1, p2);
}

interface PortViewPort {
  readonly point: Point;
  readonly x: number;
  readonly y: number;
  readonly hBlockers: readonly Node[];
  readonly vBlockers: readonly Node[];
  readonly hBoxes: readonly OVGSegmentBox[];
  readonly vBoxes: readonly OVGSegmentBox[];
}

interface PortViewOwner {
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
 * Go's `(*ovgPortView).unobstructedCounted`: `hasUnobstructedLineToPorts` for a point whose
 * aligned owners are `byX` and `byY` (ascending owner indexes), without the guard. The point
 * passes when it sees a port of `numNodes` distinct owners on its lines, or when no owner is
 * aligned with it at all.
 */
export function unobstructedCounted(
  view: OVGPortView,
  point: Point,
  byXIn: readonly number[] | undefined,
  byYIn: readonly number[] | undefined,
  numNodes: number
): [boolean, number] {
  const byX = byXIn ?? [];
  const byY = byYIn ?? [];
  let ix = 0;
  let iy = 0;
  let units = 0;
  let distinct = 0;
  const hasAlignedPort = byX.length > 0 || byY.length > 0;
  for (;;) {
    // ovgAlignedOwners.next
    units++;
    if (ix >= byX.length && iy >= byY.length) break;
    const ownerIndex =
      iy >= byY.length || (ix < byX.length && (byX[ix] as number) < (byY[iy] as number))
        ? (byX[ix] as number)
        : (byY[iy] as number);
    while (ix < byX.length && byX[ix] === ownerIndex) {
      units++;
      ix++;
    }
    while (iy < byY.length && byY[iy] === ownerIndex) {
      units++;
      iy++;
    }
    const [seen, more] = seesOwner(view.owners[ownerIndex] as PortViewOwner, point);
    units += more;
    if (seen) {
      distinct++;
      if (distinct === numNodes) return [true, units];
    }
  }
  return [!hasAlignedPort, units];
}

/** The port loop of `unobstructedCounted`: whether the point sees one of the owner's ports. */
function seesOwner(owner: PortViewOwner, point: Point): [boolean, number] {
  let units = 0;
  const px = point.x;
  const py = point.y;
  for (const port of owner.ports) {
    units++;
    if (port.x !== px && port.y !== py) continue;
    if (port.x === px && (port.x === owner.left || port.x === owner.right)) continue;
    if (port.y === py && (port.y === owner.top || port.y === owner.bottom)) continue;
    const vertical = port.x === px;
    const blockers = vertical ? port.vBlockers : port.hBlockers;
    const boxes = vertical ? port.vBoxes : port.hBoxes;
    let direct = true;
    for (let b = 0; b < blockers.length; b++) {
      units++;
      const other = blockers[b] as Node;
      if (owner.node === other || owner.invisible) continue;
      if (owner.sequence !== undefined && owner.sequence === other.sequence) continue;
      if (boxPassesThrough(boxes[b] as OVGSegmentBox, other, port.point, point)) {
        direct = false;
        break;
      }
    }
    if (direct) return [true, units];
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
    if (current.container !== undefined) current = current.container;
    else if (current.cluster !== undefined) current = current.cluster.vessel;
    else if (current.sequence !== undefined) current = current.sequence.vessel;
    else return [ancestor === undefined, units];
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
  let first = true;
  let minX = 1;
  let maxX = 0;
  let minY = 1;
  let maxY = 0;
  for (const node of nodes) {
    if (node.isContainer) continue;
    if (node.topLeft === undefined) return { nodes, bounded: false, minX, maxX, minY, maxY };
    const left = node.topLeft.x - MIN_ROUTE_NODE_CLEARANCE;
    const right = node.topLeft.x + node.width + MIN_ROUTE_NODE_CLEARANCE;
    const top = node.topLeft.y - MIN_ROUTE_NODE_CLEARANCE;
    const bottom = node.topLeft.y + node.height + MIN_ROUTE_NODE_CLEARANCE;
    if (!(left <= right && top <= bottom)) continue;
    if (first) {
      [minX, maxX, minY, maxY] = [left, right, top, bottom];
      first = false;
      continue;
    }
    if (left < minX) minX = left;
    if (right > maxX) maxX = right;
    if (top < minY) minY = top;
    if (bottom > maxY) maxY = bottom;
  }
  // With no node, the bounds stay empty (1 > 0): no point is near.
  return { nodes, bounded: true, minX, maxX, minY, maxY };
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
    let exempt = false;
    const ports = rectPorts[k] ?? [];
    if (ports.length > 0 && allowsPort) {
      for (const port of ports) {
        units++;
        if (nonNilEquals(port.point, p1) || nonNilEquals(port.point, p2)) {
          exempt = true;
          break;
        }
      }
    }
    if (exempt || !boxPassesThrough(rectBoxes[k] as OVGSegmentBox, rectangle, p1, p2)) continue;
    // A container of the owner does not block.
    if (rectangle.isContainer) {
      const [descendant, more] = isDescendantOfCounted(owner, rectangle);
      units += more;
      if (descendant) continue;
    }
    return [true, units];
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
  for (const [firstOwner, firstMetadata] of firstOwners) {
    units++;
    for (const [secondOwner, secondMetadata] of secondOwners) {
      units++;
      if (firstOwner === secondOwner) return [false, units];
      const correct = isHorizontal
        ? hasDirection(firstMetadata.directions, Orientation.Right) &&
          hasDirection(secondMetadata.directions, Orientation.Left)
        : hasDirection(firstMetadata.directions, Orientation.Bottom) &&
          hasDirection(secondMetadata.directions, Orientation.Top);
      const [firstBelowSecond, more] = isDescendantOfCounted(firstOwner, secondOwner);
      units += more;
      const [secondBelowFirst, more2] = isDescendantOfCounted(secondOwner, firstOwner);
      units += more2;
      if (correct || firstBelowSecond || secondBelowFirst) return [false, units];
    }
  }
  return [true, units];
}
