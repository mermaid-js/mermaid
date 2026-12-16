// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from d2 (lib/geo/ellipse_test.go), Copyright 2022 Terrastruct Inc.

// Ported from d2 lib/geo/ellipse_test.go (d2 411e9ce52): `TestEllipseLineIntersections`.
import { describe, expect, it } from 'vitest';
import { newEllipse, ellipseIntersections } from './ellipse.ts';
import { newPoint } from './point.ts';
import { newSegment } from './segment.ts';

const cut = (e: ReturnType<typeof newEllipse>, x1: number, y1: number, x2: number, y2: number) =>
  ellipseIntersections(e, newSegment(newPoint(x1, y1), newPoint(x2, y2)));

describe('ellipseIntersections', () => {
  it('meets lines as Go does', () => {
    let e = newEllipse(newPoint(0, 0), 11, 11);
    expect(cut(e, 0, 20, 0, -20)).toStrictEqual([newPoint(0, 11), newPoint(0, -11)]);
    // The line meets the ellipse, the segment does not.
    expect(cut(e, 0, 2, 0, -2)).toStrictEqual([]);
    expect(cut(e, 2, 2, 5, 5)).toStrictEqual([]);
    // Go folds `math.Sqrt2 / 2 * 11` at arbitrary precision.
    const x = 7.7781745930520225;
    expect(cut(e, 2, 2, 50, 50)).toStrictEqual([newPoint(x, x)]);

    e = newEllipse(newPoint(100, 200), 21, 21);
    expect(cut(e, 0, 0, 100, 150)).toHaveLength(0);
    expect(cut(e, 50, 150, 200, 250)).toHaveLength(2);
    // Tangents.
    expect(cut(e, 0, 221, 200, 221)).toHaveLength(1);
    expect(cut(e, 121, 100, 121, 300)).toHaveLength(1);
    // Floating point gives two intersections where the tangent has one. Go folds `2/math.Sqrt2`
    // to the double nearest the square root of 2.
    expect(cut(newEllipse(newPoint(1, 1), Math.SQRT2, Math.SQRT2), 1, 3, 3, 1)).not.toHaveLength(0);
  });

  it('meets nothing without a radius', () => {
    expect(cut(newEllipse(newPoint(0, 0), 0, 5), -10, 0, 10, 0)).toStrictEqual([]);
  });
});
