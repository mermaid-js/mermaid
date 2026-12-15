// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from d2 (lib/svg/path_test.go), Copyright 2022 Terrastruct Inc.

// The Go tests of d2 lib/svg/path_test.go (d2 411e9ce52) that apply to the port (#1477):
// `TestSVGPathContextTypedCommandsPreservePathData`, on the perimeter the same path draws (the
// SVG text and typed commands are not ported). `chopPrecision` has no Go test of its own.
import { describe, expect, it } from 'vitest';
import { newPoint } from '../geo/point.ts';
import {
  absolute,
  chopPrecision,
  closePath,
  curveTo,
  horizontalTo,
  lineTo,
  newSVGPathContext,
  startAt,
  verticalTo,
} from './path.ts';

describe('SvgPathContext', () => {
  it('draws the pieces of Go typed commands', () => {
    const path = newSVGPathContext(newPoint(10, 20), 2, 3);
    startAt(path, absolute(path, 1, 2));
    horizontalTo(path, true, 4);
    verticalTo(path, false, 5);
    lineTo(path, true, -2, 1);
    curveTo(path, true, 1, 2, 3, 4, 5, 6);
    closePath(path);
    const segment = (x1: number, y1: number, x2: number, y2: number) => ({
      kind: 'segment',
      segment: { start: newPoint(x1, y1), end: newPoint(x2, y2) },
    });
    expect(path.path).toStrictEqual([
      segment(12, 26, 20, 26),
      segment(20, 26, 20, 35),
      segment(20, 35, 16, 38),
      {
        kind: 'bezier',
        points: [newPoint(16, 38), newPoint(18, 44), newPoint(22, 50), newPoint(26, 56)],
      },
      segment(26, 56, 12, 26),
    ]);
  });

  it('keeps a copy of the top left', () => {
    const tl = newPoint(1, 2);
    const path = newSVGPathContext(tl, 1, 1);
    tl.x = 5;
    expect(absolute(path, 0, 0)).toStrictEqual(newPoint(1, 2));
  });

  it('rounds to whole units through float32, with +0 for zero', () => {
    expect(chopPrecision(2.5)).toBe(3);
    expect(chopPrecision(-2.5)).toBe(-3);
    expect(Object.is(chopPrecision(-0.4), 0)).toBe(true);
    expect(chopPrecision(0.49999)).toBe(0);
  });
});
