// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/nodeshape), Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/nodeshape (d2 411e9ce52): the port half of
// policy.go (`portLayout`, the port layout and fixed snap points of each kind) and the port
// methods of shape.go (`SnapPointPercentages`, `sidePorts`, `PortIndices`,
// `CenterPortIndices`, `CenterPortIndex`, and `MirroredPortIndices` from #1478). The label half
// of policy.go is label-policy.ts (#1478).

import { Orientation } from '../geo/orientation.ts';
import { KIND_TYPES } from './shape.ts';
import type { Kind, Shape, ShapeType } from './shape.ts';
import {
  C4_PERSON_SNAP_POINTS,
  calloutSnapPoints,
  CLOUD_SNAP_POINTS,
  cylinderSnapPoints,
  DIAMOND_SNAP_POINTS,
  documentSnapPoints,
  HEXAGON_SNAP_POINTS,
  OVAL_SNAP_POINTS,
  packageSnapPoints,
  parallelogramSnapPoints,
  PERSON_SNAP_POINTS,
  queueSnapPoints,
  SQUARE_SNAP_POINTS,
  stepSnapPoints,
  storedDataSnapPoints,
  tableSnapPoints,
} from './snappoints.ts';
import type { SnapPoints } from './snappoints.ts';

/**
 * Go's `portLayout`: a shape's ports numbered side by side, top, left, bottom, right.
 * `centers` lists the center ports; its last four are those of the four sides in that order.
 * `mirrored` lists pairs of ports that reflect onto each other.
 */
interface PortLayout {
  readonly sides: readonly [number, number, number, number];
  readonly centers: readonly number[];
  readonly mirrored: readonly number[];
}

/** Go's `policy`, without its labels: the port layout and the fixed snap points, if any. */
interface PortPolicy {
  readonly ports: PortLayout;
  readonly points?: SnapPoints;
}

const SQUARE_PORTS: PortLayout = {
  sides: [3, 3, 3, 3],
  centers: [1, 4, 7, 10],
  mirrored: [1, 7, 4, 10],
};
/** A table without rows; a table with rows has one side port per row and no center ports. */
const TABLE_PORTS: PortLayout = {
  sides: [3, 1, 3, 1],
  centers: [1, 3, 5, 7],
  mirrored: [1, 5, 3, 7],
};

const square: PortPolicy = { ports: SQUARE_PORTS, points: SQUARE_SNAP_POINTS };

const POLICIES: Readonly<Record<ShapeType, PortPolicy>> = {
  Square: square,
  RealSquare: square,
  Class: square,
  Text: square,
  Code: square,
  Table: { ports: TABLE_PORTS },
  Circle: square,
  Hexagon: { ports: SQUARE_PORTS, points: HEXAGON_SNAP_POINTS },
  Oval: { ports: SQUARE_PORTS, points: OVAL_SNAP_POINTS },
  Page: square,
  Image: square,
  Parallelogram: { ports: SQUARE_PORTS },
  Document: { ports: SQUARE_PORTS },
  Cylinder: { ports: SQUARE_PORTS },
  Queue: { ports: SQUARE_PORTS },
  StoredData: { ports: SQUARE_PORTS },
  // Port 0 is also a top center port, but 1 is closer to the center.
  Package: { ports: { sides: [3, 3, 3, 3], centers: [0, 1, 4, 7, 10], mirrored: [4, 10] } },
  Step: { ports: { sides: [3, 3, 3, 1], centers: [1, 4, 7, 9], mirrored: [1, 7, 4, 9] } },
  Callout: { ports: { sides: [3, 3, 4, 3], centers: [1, 4, 8, 11], mirrored: [4, 11] } },
  Cloud: {
    ports: { sides: [3, 2, 3, 2], centers: [1, 3, 6, 8], mirrored: [3, 8] },
    points: CLOUD_SNAP_POINTS,
  },
  Diamond: {
    ports: { sides: [1, 1, 1, 1], centers: [0, 1, 2, 3], mirrored: [0, 2, 1, 3] },
    points: DIAMOND_SNAP_POINTS,
  },
  Person: {
    ports: { sides: [3, 2, 3, 2], centers: [1, 3, 6, 8], mirrored: [1, 6, 3, 8] },
    points: PERSON_SNAP_POINTS,
  },
  C4Person: {
    ports: { sides: [1, 3, 3, 3], centers: [0, 2, 5, 7], mirrored: [1, 6, 3, 8] },
    points: C4_PERSON_SNAP_POINTS,
  },
};

function policyOf(kind: Kind): PortPolicy {
  return POLICIES[KIND_TYPES[kind] as ShapeType];
}

/** The snap points of the kinds whose points depend on the box. */
const BOX_SNAP_POINTS: Readonly<Partial<Record<ShapeType, (w: number, h: number) => SnapPoints>>> =
  {
    Parallelogram: (w) => parallelogramSnapPoints(w),
    Document: documentSnapPoints,
    Cylinder: cylinderSnapPoints,
    Queue: queueSnapPoints,
    Package: packageSnapPoints,
    Step: (w) => stepSnapPoints(w),
    Callout: calloutSnapPoints,
    StoredData: storedDataSnapPoints,
  };

/**
 * Go's `(*Shape).SnapPointPercentages`: the port groups in top, left, bottom and right order.
 * Shapes whose ports do not depend on their box return one shared value: callers only read it.
 */
export function snapPointPercentages(shape: Shape): SnapPoints {
  const fixed = policyOf(shape.kind).points;
  if (fixed !== undefined) return fixed;
  const byBox = BOX_SNAP_POINTS[KIND_TYPES[shape.kind] as ShapeType];
  if (byBox !== undefined) return byBox(shape.box.width, shape.box.height);
  return tableSnapPoints(shape.numColumns);
}

/** Go's `(*Shape).sidePorts`: the ports on each side, top, left, bottom, right. */
function sidePorts(shape: Shape): [number, number, number, number] {
  const sides = [...policyOf(shape.kind).ports.sides] as [number, number, number, number];
  if (shape.numColumns > 0) {
    // A table has one side port per row.
    sides[1] = shape.numColumns;
    sides[3] = shape.numColumns;
  }
  return sides;
}

/** Go's `orientationSides`: the sides whose ports serve each orientation. */
const ORIENTATION_SIDES: readonly (readonly number[])[] = [
  [0, 1], // TopLeft
  [0, 3], // TopRight
  [2, 1], // BottomLeft
  [2, 3], // BottomRight
  [0], // Top
  [3], // Right
  [2], // Bottom
  [1], // Left
];

/** Go's `(*Shape).PortIndices`: the ports available for an orientation. */
export function portIndices(shape: Shape, orientation: Orientation): number[] {
  const indices: number[] = [];
  const sidesOf = ORIENTATION_SIDES[orientation];
  if (sidesOf === undefined) return indices;
  const sides = sidePorts(shape);
  for (const side of sidesOf) {
    let first = 0;
    for (const n of sides.slice(0, side)) first += n;
    for (let i = 0; i < (sides[side] as number); i++) indices.push(first + i);
  }
  return indices;
}

/** Go's `(*Shape).CenterPortIndices`: the center port of each side (none for a table with rows). */
export function centerPortIndices(shape: Shape): number[] {
  if (shape.numColumns > 0) return [];
  return [...policyOf(shape.kind).ports.centers];
}

/** Go's `(*Shape).CenterPortIndex`: the center port for an orientation, or -1. */
export function centerPortIndex(shape: Shape, orientation: Orientation): number {
  const { centers } = policyOf(shape.kind).ports;
  if (shape.numColumns > 0 || orientation < Orientation.Top || orientation > Orientation.Left) {
    return -1;
  }
  const side = (ORIENTATION_SIDES[orientation] as readonly number[])[0] as number;
  return centers[centers.length - 4 + side] as number;
}

/**
 * Go's `(*Shape).MirroredPortIndices` (#1478): each port and its reflection; none for a table
 * with rows.
 */
export function mirroredPortIndices(shape: Shape): Map<number, number> {
  const mirrored = new Map<number, number>();
  if (shape.numColumns > 0) return mirrored;
  const pairs = policyOf(shape.kind).ports.mirrored;
  for (let i = 0; i < pairs.length; i += 2) {
    const a = pairs[i] as number;
    const b = pairs[i + 1] as number;
    mirrored.set(a, b);
    mirrored.set(b, a);
  }
  return mirrored;
}
