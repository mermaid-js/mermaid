// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from d2 (lib/shape), Copyright 2022 Terrastruct Inc.

// The Go tests of d2 lib/shape (d2 411e9ce52) for the outlines TALA reads: outline_test.go's
// `TestTraceToShapeBorderMatchesLegacy` and path_commands_test.go's
// `TestPrimitiveShapeHasNoCustomPathCommands`, as far as the port has them (#1477).
//
// `TestTraceToShapeBorderMatchesLegacy` compares the border tracer of d2's own shapes with the
// search over `Perimeter()`. TALA's shapes always take that search (shape/trace.ts), so the
// table below holds Go's own results of it instead: `shape.TraceToShapeBorder` run on js/wasm
// on a shape wrapped as TALA's `nodeshape.Shape` wraps it, for the boxes and points of the Go
// test's generators with its seed (2). Of the 72,000 traces those generators make, these are
// the first two of each outline shape that move the point, and one each that does not. All
// 72,000 matched the port bit for bit when the table was made (2026-11-28).
// `TestOutlinesMatchLegacy` and `TestCustomShapesProvideTypedPathCommands` check the SVG path
// text and typed commands, which are not ported (svg/path.ts).
import { describe, expect, it } from 'vitest';
import { newPoint } from '../geo/point.ts';
import { perimeter, traceToShapeBorder } from './trace.ts';

type Row = [string, ...number[]];

// type, box (x, y, width, height), rect point, previous point, Go's result, the rect point after.
const GO_TRACES: readonly Row[] = [
  ['Parallelogram', -41.25, -397, 15, 284, -26.25, -397, 289.75, -388, -26, -397, -26.25, -397],
  [
    'Document',
    -41.25,
    -397,
    15,
    284,
    -41.25,
    -113,
    -24.059658021756903,
    -113,
    -38,
    -113,
    -41.25,
    -113,
  ],
  [
    'Cylinder',
    -41.25,
    -397,
    15,
    284,
    -26.25,
    -297.97545163017696,
    -191.25,
    -79.97545163017696,
    -26,
    -298,
    -26.25,
    -297.97545163017696,
  ],
  ['Queue', -41.25, -397, 15, 284, -41.25, -397, -33.75, -255, -39, -358, -41.25, -397],
  ['Page', -41.25, -397, 15, 284, -26.25, -397, -85.25, -426, -26, -397, -26.25, -397],
  ['Package', -41.25, -397, 15, 284, -26.25, -397, -33.75, -255, -29, -342, -26.25, -397],
  ['Step', -41.25, -397, 15, 284, -33.25, -397, -33.75, -255, -33, -384, -33.25, -397],
  [
    'Callout',
    -41.25,
    -397,
    15,
    284,
    -28.992666924562478,
    -397,
    -40.01456495941086,
    -372.3492613461479,
    -29,
    -397,
    -28.992666924562478,
    -397,
  ],
  [
    'StoredData',
    -41.25,
    -397,
    15,
    284,
    -41.25,
    -113,
    -39.878481104407726,
    -278.1280930171157,
    -40,
    -213,
    -41.25,
    -113,
  ],
  [
    'Person',
    -41.25,
    -397,
    15,
    284,
    -32.321900059013615,
    -113,
    265.0951386170214,
    -113,
    -26,
    -113,
    -32.321900059013615,
    -113,
  ],
  [
    'C4Person',
    -41.25,
    -397,
    15,
    284,
    -26.25,
    -397,
    -37.27431711556238,
    -215.32963225702616,
    -27,
    -391,
    -26.25,
    -397,
  ],
  ['Diamond', -41.25, -397, 15, 284, -26.25, -328, 83.75, -640, -30, -317, -26.25, -328],
  ['Oval', -41.25, -397, 15, 284, -26.25, -113, -15.274889394971307, -113, -34, -113, -26.25, -113],
  [
    'Circle',
    -41.25,
    -397,
    15,
    284,
    -41.25,
    -113,
    -41.25,
    67.63331366338411,
    -41,
    -255,
    -41.25,
    -113,
  ],
  [
    'Hexagon',
    -41.25,
    -397,
    15,
    284,
    -41.25,
    -397,
    -41.25,
    -494.7190783041477,
    -41,
    -397,
    -41.25,
    -397,
  ],
  [
    'Cloud',
    -41.25,
    -397,
    15,
    284,
    -41.25,
    -191.64465091778268,
    -202.25,
    -504.64465091778266,
    -41,
    -191,
    -41.25,
    -191.64465091778268,
  ],
  [
    'Parallelogram',
    74,
    835,
    277,
    295,
    351,
    988.855043691505,
    130.35808506853652,
    1098.0304035747392,
    337,
    996,
    351,
    988.855043691505,
  ],
  ['Document', 74, 835, 277, 295, 74, 1130, -191.47346251267447, 1130, 138, 1130, 74, 1130],
  ['Cylinder', 74, 835, 277, 295, 351, 835, 290, 1113, 347, 852, 351, 835],
  ['Page', 74, 835, 277, 295, 74, 835, 333.37222949210815, 835, 75, 835, 74, 835],
  [
    'Step',
    74,
    835,
    277,
    295,
    344.2422365669205,
    835,
    212.5,
    982.5,
    322,
    860,
    344.2422365669205,
    835,
  ],
  [
    'StoredData',
    74,
    835,
    277,
    295,
    192.84429285345033,
    835,
    192.84429285345033,
    842.7883879352942,
    193,
    835,
    192.84429285345033,
    835,
  ],
  ['Person', 74, 835, 277, 295, 351, 1130, 52.36573250147836, 1130, 350, 1130, 351, 1130],
  [
    'C4Person',
    74,
    835,
    277,
    295,
    232.79468187082554,
    1130,
    212.5,
    982.5,
    233,
    1130,
    232.79468187082554,
    1130,
  ],
  ['Diamond', 74, 835, 277, 295, 74, 835, 212.5, 982.5, 143, 908, 74, 835],
  ['Oval', 74, 835, 277, 295, 351, 960, 545, 637, 350, 962, 351, 960],
  ['Circle', 74, 835, 277, 295, 351, 1130, 137.13453027973483, 1130, 213, 1130, 351, 1130],
  ['Hexagon', 74, 835, 277, 295, 138, 1130, 138, 929.4398432052383, 138, 1119, 138, 1130],
  ['Cloud', 74, 835, 277, 295, 74, 1130, -165, 1451, 91, 1107, 74, 1130],
  [
    'Queue',
    -132.33333333333334,
    -11,
    298,
    117,
    -132.33333333333334,
    -11,
    61.66666666666666,
    -171,
    -132,
    -11,
    -132.3333282470703,
    -11,
  ],
  [
    'Package',
    -132.33333333333334,
    -11,
    298,
    117,
    88.66666666666666,
    -11,
    16.666666666666657,
    47.5,
    60,
    12,
    88.66666666666666,
    -11,
  ],
  [
    'Callout',
    -132.33333333333334,
    -11,
    298,
    117,
    -132.33333333333334,
    65.66075953587367,
    -367.461324357223,
    65.66075953587367,
    17,
    66,
    -132.33333333333334,
    65.66075953587367,
  ],
  ['Cloud', 381, 246, 302, 176, 381, 246, 384.72387655742, 246, 381, 246, 381, 246],
  [
    'Circle',
    378,
    393,
    132.37018692026828,
    262,
    378,
    655,
    378,
    566.2151960190083,
    378,
    655,
    378,
    655,
  ],
  [
    'Diamond',
    121,
    357,
    330.0108213487849,
    11,
    278,
    368,
    286.00541067439246,
    362.5,
    278,
    368,
    278,
    368,
  ],
];

describe('TraceToShapeBorder', () => {
  it.each(GO_TRACES)('matches Go on a %s', (type, ...v: number[]) => {
    const [x, y, width, height, rx, ry, px, py, gx, gy, ax, ay] = v;
    const rect = newPoint(rx as number, ry as number);
    const prev = newPoint(px as number, py as number);
    const box = {
      topLeft: newPoint(x as number, y as number),
      width: width as number,
      height: height as number,
    };
    const got = traceToShapeBorder({ type, box }, rect, prev);
    expect([got.x, got.y, rect.x, rect.y, prev.x, prev.y]).toStrictEqual([gx, gy, ax, ay, px, py]);
    expect(got).not.toBe(rect);
  });

  it('returns the point itself for a rectangular shape and the empty type', () => {
    const box = { topLeft: newPoint(0, 0), width: 10, height: 20 };
    for (const type of ['', 'Square', 'Table', 'Image']) {
      const rect = newPoint(0.1, 0);
      expect(traceToShapeBorder({ type, box }, rect, newPoint(5, -40))).toBe(rect);
      expect(rect).toStrictEqual(newPoint(0.1, 0));
    }
  });

  it('cuts the point to float32 in place when the line meets no border', () => {
    const box = { topLeft: newPoint(0, 0), width: 100, height: 100 };
    const rect = newPoint(0.1, 500);
    const got = traceToShapeBorder({ type: 'Circle', box }, rect, newPoint(0.1, 600));
    expect(rect).toStrictEqual(newPoint(Math.fround(0.1), 500));
    expect(got).toStrictEqual(newPoint(0, 500));
  });
});

describe('Perimeter', () => {
  // path_commands_test.go's `TestPrimitiveShapeHasNoCustomPathCommands`: a rectangle has no
  // outline of its own.
  it('is empty for a rectangle', () => {
    const box = { topLeft: newPoint(0, 0), width: 10, height: 20 };
    expect(perimeter({ type: 'Square', box })).toStrictEqual([]);
  });

  it('is an ellipse for a circle and an oval, and the body and head for a C4 person', () => {
    const box = { topLeft: newPoint(7.5, -4.25), width: 120, height: 90 };
    expect(perimeter({ type: 'Oval', box })).toStrictEqual([
      { kind: 'ellipse', ellipse: { center: newPoint(67.5, 40.75), rx: 60, ry: 45 } },
    ]);
    const c4 = perimeter({ type: 'C4Person', box });
    expect(c4.map((piece) => piece.kind)).toStrictEqual([
      'bezier',
      'segment',
      'bezier',
      'segment',
      'bezier',
      'segment',
      'bezier',
      'segment',
      'ellipse',
    ]);
  });
});
