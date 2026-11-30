// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from d2 (lib/geo/orientation.go), Copyright 2022 Terrastruct Inc.

// Ported from d2 lib/geo/orientation.go (d2 411e9ce52): `(Orientation).ToString`.

import { Orientation } from './orientation.ts';

const NAMES: ReadonlyMap<Orientation, string> = new Map<Orientation, string>([
  [Orientation.TopLeft, 'TopLeft'],
  [Orientation.TopRight, 'TopRight'],
  [Orientation.BottomLeft, 'BottomLeft'],
  [Orientation.BottomRight, 'BottomRight'],
  [Orientation.Top, 'Top'],
  [Orientation.Right, 'Right'],
  [Orientation.Bottom, 'Bottom'],
  [Orientation.Left, 'Left'],
]);

/** Go's `(Orientation).ToString`: the name, or the empty string for `NONE`. */
export function orientationToString(o: Orientation): string {
  return NAMES.get(o) ?? '';
}
