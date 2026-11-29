// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/nodeshape/snappoints.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/nodeshape/snappoints.go and `tableSnapPoints`
// of table.go (d2 411e9ce52): each shape's snap points (its ports), as fractions of its box,
// in top, left, bottom and right order. The fixed lists are shared values: callers only read
// them.

import { bezierAt, newBezierCurve } from '../geo/bezier.ts';
import { newPoint, newRelativePoint } from '../geo/point.ts';
import type { RelativePoint } from '../geo/point.ts';
import { round } from '../go-math/mod.ts';
import { stepWedgeWidth } from '../shape/step.ts';

/** The snap points of one side. */
export type SnapSide = readonly RelativePoint[];

/** Snap points by side: top, left, bottom, right. */
export type SnapPoints = readonly SnapSide[];

const rp = newRelativePoint;

export const SQUARE_SNAP_POINTS: SnapPoints = [
  [rp(0.25, 0), rp(0.5, 0), rp(0.75, 0)],
  [rp(0, 0.25), rp(0, 0.5), rp(0, 0.75)],
  [rp(0.25, 1), rp(0.5, 1), rp(0.75, 1)],
  [rp(1, 0.25), rp(1, 0.5), rp(1, 0.75)],
];

export const OVAL_SNAP_POINTS: SnapPoints = [
  [rp(0.25, 0.066), rp(0.5, 0), rp(0.75, 0.066)],
  [rp(0.066, 0.25), rp(0, 0.5), rp(0.066, 0.75)],
  [rp(0.25, 0.934), rp(0.5, 1), rp(0.75, 0.934)],
  [rp(0.934, 0.25), rp(1, 0.5), rp(0.934, 0.75)],
];

export const HEXAGON_SNAP_POINTS: SnapPoints = [
  [rp(0.25, 0), rp(0.5, 0), rp(0.75, 0)],
  [rp(0.125, 0.25), rp(0, 0.5), rp(0.125, 0.75)],
  [rp(0.25, 1), rp(0.5, 1), rp(0.75, 1)],
  [rp(0.875, 0.25), rp(1, 0.5), rp(0.875, 0.75)],
];

export const CLOUD_SNAP_POINTS: SnapPoints = [
  [rp(0.16, 0.368), rp(0.378, 0.155), rp(0.815, 0.328)],
  [rp(0, 0.7), rp(0.066, 0.935)],
  [rp(0.25, 1), rp(0.5, 1), rp(0.75, 1)],
  [rp(1, 0.7), rp(0.95, 0.89)],
];

export const DIAMOND_SNAP_POINTS: SnapPoints = [
  [rp(0.5, 0)],
  [rp(0, 0.5)],
  [rp(0.5, 1)],
  [rp(1, 0.5)],
];

export const PERSON_SNAP_POINTS: SnapPoints = [
  [rp(0.21, 0.122), rp(0.5, 0), rp(0.79, 0.122)],
  [rp(0.135, 0.35), rp(0.08, 0.75)],
  [rp(0.25, 0.985), rp(0.5, 1), rp(0.75, 0.985)],
  [rp(0.865, 0.35), rp(0.92, 0.75)],
];

export const C4_PERSON_SNAP_POINTS: SnapPoints = [
  [rp(0.5, 0)],
  [rp(0, 0.45), rp(0, 0.65), rp(0, 0.85)],
  [rp(0.25, 1), rp(0.5, 1), rp(0.75, 1)],
  [rp(1, 0.45), rp(1, 0.65), rp(1, 0.85)],
];

/** Go's `parallelogramSnapPoints`. */
export function parallelogramSnapPoints(width: number): SnapPoints {
  let wedgeWidth = 26.0;
  if (width < wedgeWidth) wedgeWidth = width / 2.0;
  const side = (width - wedgeWidth) / width;
  return [
    [
      rp(wedgeWidth / width + side * 0.25, 0),
      rp(wedgeWidth / width + side * 0.5, 0),
      rp(wedgeWidth / width + side * 0.75, 0),
    ],
    [
      rp((wedgeWidth / 2.0 + wedgeWidth) / 2.0 / width, 0.25),
      rp(wedgeWidth / 2.0 / width, 0.5),
      rp(wedgeWidth / 2.0 / 2.0 / width, 0.75),
    ],
    [rp(side * 0.25, 1), rp(side * 0.5, 1), rp(side * 0.75, 1)],
    [
      rp(side + (wedgeWidth / 2.0 + wedgeWidth) / 2.0 / width, 0.25),
      rp(side + wedgeWidth / 2.0 / width, 0.5),
      rp(side + wedgeWidth / 2.0 / 2.0 / width, 0.75),
    ],
  ];
}

// Go folds `16.3/18.925` and the others at arbitrary precision, then rounds once. The
// quotients of the reduced integers round once too, so they are the same doubles.
const DOCUMENT_WAVE_BASE = 652 / 757;
const DOCUMENT_WAVE_LOW = 792 / 757;
const DOCUMENT_WAVE_HIGH = 512 / 757;

/** Go's `documentSnapPoints`. */
export function documentSnapPoints(width: number, height: number): SnapPoints {
  const bottomLeftMidpoint = bezierAt(
    newBezierCurve([
      newPoint(0, height * DOCUMENT_WAVE_BASE),
      newPoint(width / 6, height * DOCUMENT_WAVE_LOW),
      newPoint(width / 3, height * DOCUMENT_WAVE_LOW),
      newPoint(width / 2, height * DOCUMENT_WAVE_BASE),
    ]),
    0.5
  );
  const bottomRightCurve = newBezierCurve([
    newPoint(width / 2, height * DOCUMENT_WAVE_BASE),
    newPoint((width * 2) / 3, height * DOCUMENT_WAVE_HIGH),
    newPoint((width * 5) / 6, height * DOCUMENT_WAVE_HIGH),
    newPoint(width, height * DOCUMENT_WAVE_BASE),
  ]);
  const rightStart = bezierAt(bottomRightCurve, 0);
  const rightMiddle = bezierAt(bottomRightCurve, 0.5);
  // The top, left and right sides are a square's.
  const [top, left, , right] = SQUARE_SNAP_POINTS as [SnapSide, SnapSide, SnapSide, SnapSide];
  return [
    top,
    left,
    [
      rp(bottomLeftMidpoint.x / width, bottomLeftMidpoint.y / height),
      rp(rightStart.x / width, rightStart.y / height),
      rp(rightMiddle.x / width, rightMiddle.y / height),
    ],
    right,
  ];
}

const CONTROL_POINTS_MULTIPLIER = 0.45;

/** Go's `cylinderSnapPoints`. */
export function cylinderSnapPoints(width: number, height: number): SnapPoints {
  let arcDepth = 24.0;
  const m = CONTROL_POINTS_MULTIPLIER;
  if (height < arcDepth * 2) arcDepth = height / 2.0;
  const midpoint = (points: Parameters<typeof newBezierCurve>[0]) =>
    bezierAt(newBezierCurve(points), 0.5);
  const topLeft = midpoint([
    newPoint(0, arcDepth),
    newPoint(0, 0),
    newPoint(width * m, 0),
    newPoint(width / 2.0, 0),
  ]);
  const topRight = midpoint([
    newPoint(width / 2.0, 0),
    newPoint(width - width * m, 0),
    newPoint(width, 0),
    newPoint(width, arcDepth),
  ]);
  const bottomRight = midpoint([
    newPoint(width, height - arcDepth),
    newPoint(width, height),
    newPoint(width - width * m, height),
    newPoint(width / 2.0, height),
  ]);
  const bottomLeft = midpoint([
    newPoint(width / 2.0, height),
    newPoint(width * m, height),
    newPoint(0, height),
    newPoint(0, height - arcDepth),
  ]);
  const side = (fraction: number) =>
    arcDepth / height + ((height - arcDepth * 2) / height) * fraction;
  return [
    [
      rp(topLeft.x / width, topLeft.y / height),
      rp(0.5, 0),
      rp(topRight.x / width, topRight.y / height),
    ],
    [rp(0, side(0.25)), rp(0, side(0.5)), rp(0, side(0.75))],
    [
      rp(bottomLeft.x / width, bottomLeft.y / height),
      rp(0.5, 1),
      rp(bottomRight.x / width, bottomRight.y / height),
    ],
    [rp(1, side(0.25)), rp(1, side(0.5)), rp(1, side(0.75))],
  ];
}

/** Go's `queueSnapPoints`. */
export function queueSnapPoints(width: number, height: number): SnapPoints {
  let arcDepth = 24.0;
  const m = CONTROL_POINTS_MULTIPLIER;
  if (width < arcDepth * 2) arcDepth = width / 2.0;
  const midpoint = (points: Parameters<typeof newBezierCurve>[0]) =>
    bezierAt(newBezierCurve(points), 0.5);
  const topLeft = midpoint([
    newPoint(arcDepth, 0),
    newPoint(0, 0),
    newPoint(0, height * m),
    newPoint(0, height / 2.0),
  ]);
  const topRight = midpoint([
    newPoint(width - arcDepth, 0),
    newPoint(width, 0),
    newPoint(width, height * m),
    newPoint(width, height / 2.0),
  ]);
  const bottomRight = midpoint([
    newPoint(width, height / 2.0),
    newPoint(width, height - height * m),
    newPoint(width, height),
    newPoint(width - arcDepth, height),
  ]);
  const bottomLeft = midpoint([
    newPoint(0, height / 2.0),
    newPoint(0, height - height * m),
    newPoint(0, height),
    newPoint(arcDepth, height),
  ]);
  const side = (fraction: number) => arcDepth / width + ((width - arcDepth * 2) / width) * fraction;
  return [
    [rp(side(0.25), 0), rp(side(0.5), 0), rp(side(0.75), 0)],
    [
      rp(topLeft.x / width, topLeft.y / height),
      rp(0, 0.5),
      rp(bottomLeft.x / width, bottomLeft.y / height),
    ],
    [rp(side(0.25), 1), rp(side(0.5), 1), rp(side(0.75), 1)],
    [
      rp(topRight.x / width, topRight.y / height),
      rp(1, 0.5),
      rp(bottomRight.x / width, bottomRight.y / height),
    ],
  ];
}

/** Go's `packageSnapPoints`. */
export function packageSnapPoints(width: number, height: number): SnapPoints {
  const verticalScalar = 0.2;
  const horizontalScalar = 0.5;
  const minTopHeight = 34.0;
  const maxTopHeight = 55.0;
  const minTopWidth = 50.0;
  const maxTopWidth = 150.0;
  let topWidth = Math.min(maxTopWidth, Math.max(minTopWidth, width * horizontalScalar));
  if (width < 2 * minTopWidth) topWidth = width * horizontalScalar;
  let topHeight = Math.min(maxTopHeight, Math.max(minTopHeight, height * verticalScalar));
  if (height < 2 * minTopHeight) topHeight = height * verticalScalar;
  const topWidthRatio = topWidth / width;
  const topHeightRatio = topHeight / height;
  const negativeTopWidthRatio = 1 - topWidthRatio;
  const negativeTopHeightRatio = 1 - topHeightRatio;
  const side = (fraction: number) => topHeightRatio + negativeTopHeightRatio * fraction;
  return [
    [
      rp(topWidthRatio * 0.33, 0),
      rp(topWidthRatio * 0.66, 0),
      rp(topWidthRatio + negativeTopWidthRatio * 0.5, topHeightRatio),
    ],
    [rp(0, side(0.25)), rp(0, side(0.5)), rp(0, side(0.75))],
    [rp(0.25, 1), rp(0.5, 1), rp(0.75, 1)],
    [rp(1, side(0.25)), rp(1, side(0.5)), rp(1, side(0.75))],
  ];
}

/** Go's `stepSnapPoints`. */
export function stepSnapPoints(width: number): SnapPoints {
  const wedgeWidth = stepWedgeWidth(width);
  const side = (width - wedgeWidth) / width;
  return [
    [rp(side * 0.25, 0), rp(side * 0.5, 0), rp(side * 0.75, 0)],
    [
      rp(wedgeWidth / width / 2, 0.25),
      rp(wedgeWidth / width, 0.5),
      rp(wedgeWidth / width / 2, 0.75),
    ],
    [rp(side * 0.25, 1), rp(side * 0.5, 1), rp(side * 0.75, 1)],
    [rp(1, 0.5)],
  ];
}

/** Go's `calloutSnapPoints`. */
export function calloutSnapPoints(width: number, height: number): SnapPoints {
  let tipWidth = 30.0;
  let tipHeight = 45.0;
  if (width < tipWidth * 2) tipWidth = width / 2.0;
  if (height < tipHeight * 2) tipHeight = height / 2.0;
  const body = (height - tipHeight) / height;
  return [
    [rp(0.25, 0), rp(0.5, 0), rp(0.75, 0)],
    [rp(0, body * 0.25), rp(0, body * 0.5), rp(0, body * 0.75)],
    [
      rp(0.5 * 0.33, body),
      rp(0.5 * 0.66, body),
      rp(0.5, 1),
      rp(1 - ((width / 2.0 - tipWidth) / width) * 0.5, body),
    ],
    [rp(1, body * 0.25), rp(1, body * 0.5), rp(1, body * 0.75)],
  ];
}

/** Go's `storedDataSnapPoints`. */
export function storedDataSnapPoints(width: number, height: number): SnapPoints {
  let wedgeWidth = 15.0;
  if (width < wedgeWidth) wedgeWidth = width / 2;
  const m = 0.27;
  const midpoint = (points: Parameters<typeof newBezierCurve>[0]) =>
    bezierAt(newBezierCurve(points), 0.5);
  const topLeft = midpoint([
    newPoint(wedgeWidth, 0.0),
    newPoint(wedgeWidth - wedgeWidth * m, 0.0),
    newPoint(0.0, height * m),
    newPoint(0.0, height / 2.0),
  ]);
  const bottomLeft = midpoint([
    newPoint(wedgeWidth, height),
    newPoint(wedgeWidth - wedgeWidth * m, height),
    newPoint(0.0, height - height * m),
    newPoint(0.0, height / 2.0),
  ]);
  const topRight = midpoint([
    newPoint(width, 0),
    newPoint(width - wedgeWidth * m, 0),
    newPoint(width - wedgeWidth, height * m),
    newPoint(width - wedgeWidth, height / 2.0),
  ]);
  const bottomRight = midpoint([
    newPoint(width - wedgeWidth, height / 2.0),
    newPoint(width - wedgeWidth, height - height * m),
    newPoint(width - wedgeWidth * m, height),
    newPoint(width, height),
  ]);
  const sideWidthPercentage = (width - wedgeWidth) / width;
  const start = 1 - sideWidthPercentage;
  return [
    [
      rp(start + 0.25 * sideWidthPercentage, 0),
      rp(start + 0.5 * sideWidthPercentage, 0),
      rp(start + 0.75 * sideWidthPercentage, 0),
    ],
    [
      rp(topLeft.x / width, topLeft.y / height),
      rp(0.0, 0.5),
      rp(bottomLeft.x / width, bottomLeft.y / height),
    ],
    [
      rp(start + 0.25 * sideWidthPercentage, 1),
      rp(start + 0.5 * sideWidthPercentage, 1),
      rp(start + 0.75 * sideWidthPercentage, 1),
    ],
    [
      rp(topRight.x / width, topRight.y / height),
      rp((width - wedgeWidth) / width, 0.5),
      rp(bottomRight.x / width, bottomRight.y / height),
    ],
  ];
}

/** Go's `tableSnapPoints` (table.go): one side port per row, or one on each side. */
export function tableSnapPoints(numColumns: number): SnapPoints {
  const left: RelativePoint[] = [];
  const right: RelativePoint[] = [];
  if (numColumns === 0) {
    left.push(rp(0, 0.5));
    right.push(rp(1, 0.5));
  } else {
    const rowHeightPercentage = 1 / (numColumns + 1);
    const midRowPercentage = rowHeightPercentage / 2;
    for (
      let fraction = rowHeightPercentage + midRowPercentage;
      fraction < 1;
      fraction += rowHeightPercentage
    ) {
      const h = round(fraction * 10_000) / 10_000;
      left.push(rp(0, h));
      right.push(rp(1, h));
    }
  }
  return [
    [rp(0.25, 0), rp(0.5, 0), rp(0.75, 0)],
    left,
    [rp(0.25, 1), rp(0.5, 1), rp(0.75, 1)],
    right,
  ];
}
