// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout), Copyright 2022 Terrastruct Inc.

// Ports TestCountSegmentCrossingsEndpointContract of d2's layoutgraph/segment_crossing_test.go
// (d2 411e9ce52). The cancellation test has no counterpart: the port has no cancellation.
import { describe, expect, it } from 'vitest';
import { countSegmentCrossings, segmentsCross } from './segment-crossing.ts';
import type { CrossingSegment } from './segment-crossing.ts';

const seg = (x1: number, y1: number, x2: number, y2: number): CrossingSegment => ({
  start: { x: x1, y: y1 },
  end: { x: x2, y: y2 },
});

describe('countSegmentCrossings', () => {
  const cases: [string, CrossingSegment[], number][] = [
    ['ordinary crossing', [seg(0, 0, 2, 2), seg(0, 2, 2, 0)], 1],
    ['equal starts', [seg(0, 0, 2, 2), seg(0, 0, 2, 0)], 0],
    ['equal ends', [seg(0, 0, 2, 2), seg(0, 2, 2, 2)], 0],
    ['end touches start', [seg(0, 0, 2, 2), seg(2, 2, 4, 0)], 1],
    ['parallel overlap', [seg(0, 0, 2, 0), seg(1, 0, 3, 0)], 0],
  ];
  it.each(cases)('%s', (_name, segments, want) => {
    expect(countSegmentCrossings(segments)).toBe(want);
  });

  it('counts every crossing pair of three segments', () => {
    const star = [seg(0, 0, 10, 10), seg(0, 10, 10, 0), seg(5, -5, 5, 15)];
    expect(countSegmentCrossings(star)).toBe(3);
  });

  it('is zero for fewer than two segments', () => {
    expect(countSegmentCrossings([])).toBe(0);
    expect(countSegmentCrossings([seg(0, 0, 1, 1)])).toBe(0);
  });
});

describe('segmentsCross', () => {
  it('ignores parallel and disjoint segments', () => {
    expect(segmentsCross({ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 0, y: 1 }, { x: 1, y: 1 })).toBe(
      false
    );
    expect(segmentsCross({ x: 0, y: 0 }, { x: 1, y: 1 }, { x: 3, y: 0 }, { x: 0, y: 3 })).toBe(
      false
    );
  });
});
