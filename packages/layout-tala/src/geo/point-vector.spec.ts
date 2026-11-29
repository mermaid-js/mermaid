// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from d2 (lib/geo/vector_test.go), Copyright 2022 Terrastruct Inc.

// Ported from d2 lib/geo/vector_test.go and point_test.go (d2 411e9ce52): the tests of the
// functions point-vector.ts ports (`TestExtendVerticalLineSegments`,
// `TestExtendHorizontalLineSegment`, `TestExtendDiagonalLineSegment`, `TestVectorLength`,
// `TestVectorUnit`, `TestVectorAddLength`, `TestAddVector`, `TestVectorTo`).
import { describe, expect, it } from 'vitest';
import { newPoint } from './point.ts';
import {
  addLength,
  addVector,
  distanceToLine,
  multiplyVector,
  truncateFloat32,
  unitVector,
  vectorLength,
  vectorTo,
} from './point-vector.ts';
import { PRECISION, precisionCompare } from './precision.ts';

const extend = (x1: number, y1: number, x2: number, y2: number, factor: number) => {
  const p1 = newPoint(x1, y1);
  const p2 = newPoint(x2, y2);
  return [
    addVector(p1, multiplyVector(vectorTo(p1, p2), factor)),
    addVector(p2, multiplyVector(vectorTo(p2, p1), factor)),
  ];
};

describe('points and vectors', () => {
  it('extends segments', () => {
    expect(extend(0, 0, 0, 1, 2)).toStrictEqual([newPoint(0, 2), newPoint(0, -1)]);
    expect(extend(0, 0, 1, 0, 1.5)).toStrictEqual([newPoint(1.5, 0), newPoint(-0.5, 0)]);
    expect(extend(0, 0, 3, 1, 2)).toStrictEqual([newPoint(6, 2), newPoint(-3, -1)]);
  });

  it('measures, scales and extends vectors', () => {
    expect(vectorLength([3, 4])).toBe(5);
    const unit = unitVector([3, 4]);
    expect(precisionCompare(unit[0], 3 / 5, PRECISION)).toBe(0);
    expect(precisionCompare(unit[1], 4 / 5, PRECISION)).toBe(0);
    expect(precisionCompare(vectorLength(addLength([3, 4], 8)), 13, PRECISION)).toBe(0);
  });

  it('adds vectors to points and makes vectors between them', () => {
    expect(addVector(newPoint(1.5, 5.3), [-3.5, -2.3])).toStrictEqual(newPoint(-2, 3));
    const c = vectorTo(newPoint(1.5, 5.3), newPoint(-2, 3));
    expect(precisionCompare(c[0], -3.5, PRECISION)).toBe(0);
    expect(precisionCompare(c[1], -2.3, PRECISION)).toBe(0);
  });

  it('measures the distance to a segment, beyond its ends too', () => {
    expect(distanceToLine(newPoint(5, 3), newPoint(0, 0), newPoint(10, 0))).toBe(3);
    expect(distanceToLine(newPoint(-3, 4), newPoint(0, 0), newPoint(10, 0))).toBe(5);
    expect(distanceToLine(newPoint(13, 4), newPoint(0, 0), newPoint(10, 0))).toBe(5);
    expect(distanceToLine(newPoint(3, 4), newPoint(0, 0), newPoint(0, 0))).toBe(5);
  });

  it('cuts a point to float32 in place', () => {
    const p = newPoint(0.1, 2);
    truncateFloat32(p);
    expect(p).toStrictEqual(newPoint(Math.fround(0.1), 2));
  });
});
