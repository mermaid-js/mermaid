// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from d2 (lib/geo/orientation.go), Copyright 2022 Terrastruct Inc.

// Ported from d2 lib/geo/orientation.go (d2 411e9ce52): the methods of `Orientation` that
// placement scoring uses. The values themselves are in `orientation.ts`.

import { Orientation } from './orientation.ts';

/** Go's `(Orientation).IsDiagonal`. */
export function isDiagonal(o: Orientation): boolean {
  return (
    o === Orientation.TopLeft ||
    o === Orientation.TopRight ||
    o === Orientation.BottomLeft ||
    o === Orientation.BottomRight
  );
}

/** Go's `(Orientation).IsHorizontal`. */
export function isHorizontal(o: Orientation): boolean {
  return o === Orientation.Left || o === Orientation.Right;
}

/** Go's `(Orientation).IsVertical`. */
export function isVertical(o: Orientation): boolean {
  return o === Orientation.Top || o === Orientation.Bottom;
}

/** Go's `(Orientation).GetOpposite`; `NONE` is its own opposite. */
export function getOpposite(o: Orientation): Orientation {
  switch (o) {
    case Orientation.TopLeft:
      return Orientation.BottomRight;
    case Orientation.TopRight:
      return Orientation.BottomLeft;
    case Orientation.BottomLeft:
      return Orientation.TopRight;
    case Orientation.BottomRight:
      return Orientation.TopLeft;
    case Orientation.Top:
      return Orientation.Bottom;
    case Orientation.Bottom:
      return Orientation.Top;
    case Orientation.Right:
      return Orientation.Left;
    case Orientation.Left:
      return Orientation.Right;
    case Orientation.NONE:
      return o;
  }
}
