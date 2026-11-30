// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from d2 (lib/geo/point.go), Copyright 2022 Terrastruct Inc.

// Ported from d2 lib/geo/point.go (d2 411e9ce52): `Points.GetMedian` and
// `(*Point).GetOrientation`.

import { GoPanic } from '../go-runtime/panic.ts';
import { sortFloat64s } from '../go-sort/index.ts';
import { Orientation } from './orientation.ts';
import type { Point } from './point.ts';

/**
 * Go's `(Points).GetMedian`: the median x and the median y, each the mean of the two middle
 * values for an even count. No points panic in Go, as they throw here.
 */
export function getMedian(ps: readonly Point[]): Point {
  const xs: number[] = [];
  const ys: number[] = [];
  for (const p of ps) {
    xs.push(p.x);
    ys.push(p.y);
  }
  sortFloat64s(xs);
  sortFloat64s(ys);
  const middleIndex = Math.trunc(xs.length / 2);
  if (middleIndex >= xs.length) throw new GoPanic('median of no points');
  let medianX = xs[middleIndex] as number;
  let medianY = ys[middleIndex] as number;
  if (xs.length % 2 === 0) {
    medianX += xs[middleIndex - 1] as number;
    medianX /= 2;
    medianY += ys[middleIndex - 1] as number;
    medianY /= 2;
  }
  return { x: medianX, y: medianY };
}

/**
 * Go's `(*Point).GetOrientation`: where `pFrom` lies as seen from `pTo` (`pFrom` left of `pTo`
 * is `Left`).
 */
export function getOrientation(pFrom: Point, pTo: Point): Orientation {
  if (pFrom.y < pTo.y) {
    if (pFrom.x < pTo.x) return Orientation.TopLeft;
    if (pFrom.x > pTo.x) return Orientation.TopRight;
    return Orientation.Top;
  }
  if (pFrom.y > pTo.y) {
    if (pFrom.x < pTo.x) return Orientation.BottomLeft;
    if (pFrom.x > pTo.x) return Orientation.BottomRight;
    return Orientation.Bottom;
  }
  if (pFrom.x < pTo.x) return Orientation.Left;
  if (pFrom.x > pTo.x) return Orientation.Right;
  return Orientation.NONE;
}
