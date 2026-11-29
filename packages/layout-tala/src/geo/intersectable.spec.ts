// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from d2 (lib/geo/segment_test.go), Copyright 2022 Terrastruct Inc.

// Ported from d2 lib/geo/segment_test.go (d2 411e9ce52): `TestSegmentIntersections`. The
// Bezier pieces have no Go test of their own; d2's shape traces exercise them
// (shape/trace.spec.ts), as do the cases below.
// cspell:ignore Intersectable intersectable
import { describe, expect, it } from 'vitest';
import { intersections } from './intersectable.ts';
import { newPoint } from './point.ts';
import { newSegment } from './segment.ts';

const seg = (x1: number, y1: number, x2: number, y2: number) =>
  newSegment(newPoint(x1, y1), newPoint(x2, y2));

describe('intersections', () => {
  it('of two segments', () => {
    const s1 = { kind: 'segment', segment: seg(0, 0, 10, 10) } as const;
    expect(intersections(s1, seg(0, 10, 10, 0))).toStrictEqual([newPoint(5, 5)]);
    expect(intersections(s1, seg(10, 10, 10, 0))).toStrictEqual([newPoint(10, 10)]);
    expect(intersections(s1, seg(0, 0, 0, 10))).toStrictEqual([newPoint(0, 0)]);
    expect(intersections(s1, seg(3, 8, 2, 15))).toStrictEqual([]);
  });

  it('of a cubic Bezier and a segment', () => {
    // The arch from (0, 0) to (10, 0), its top at y = 7.5.
    const arch = {
      kind: 'bezier',
      points: [newPoint(0, 0), newPoint(0, 10), newPoint(10, 10), newPoint(10, 0)],
    } as const;
    const [top, ...more] = intersections(arch, seg(5, -5, 5, 20));
    expect(more).toStrictEqual([]);
    expect(top?.x).toBeCloseTo(5, 12);
    expect(top?.y).toBeCloseTo(7.5, 12);
    expect(intersections(arch, seg(-5, 2, 15, 2))).toHaveLength(2);
    expect(intersections(arch, seg(-5, 9, 15, 9))).toStrictEqual([]);
    // A straight curve gives the lower-degree roots.
    const line = {
      kind: 'bezier',
      points: [newPoint(0, 0), newPoint(1, 0), newPoint(2, 0), newPoint(3, 0)],
    } as const;
    expect(intersections(line, seg(1.5, -1, 1.5, 1))).toStrictEqual([{ x: 1.5, y: 0 }]);
  });
});
