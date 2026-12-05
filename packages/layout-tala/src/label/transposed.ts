// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from d2 (lib/label/label.go), Copyright 2022 Terrastruct Inc.

// Ported from d2 lib/label/label.go (d2 411e9ce52): `Position.Transposed`, which the hierarchy
// placement (#1468) calls when it lays a left-to-right hierarchy out top to bottom.

import { positionFromString } from './position.ts';
import type { Position } from './position.ts';

const TRANSPOSED_PAIRS: ReadonlyMap<Position, Position> = (() => {
  const pairs: readonly (readonly [string, string])[] = [
    ['OUTSIDE_TOP_LEFT', 'OUTSIDE_LEFT_TOP'],
    ['OUTSIDE_TOP_CENTER', 'OUTSIDE_LEFT_MIDDLE'],
    ['OUTSIDE_TOP_RIGHT', 'OUTSIDE_LEFT_BOTTOM'],
    ['OUTSIDE_BOTTOM_LEFT', 'OUTSIDE_RIGHT_TOP'],
    ['OUTSIDE_BOTTOM_CENTER', 'OUTSIDE_RIGHT_MIDDLE'],
    ['OUTSIDE_BOTTOM_RIGHT', 'OUTSIDE_RIGHT_BOTTOM'],
    ['BORDER_TOP_LEFT', 'BORDER_LEFT_TOP'],
    ['BORDER_TOP_CENTER', 'BORDER_LEFT_MIDDLE'],
    ['BORDER_TOP_RIGHT', 'BORDER_LEFT_BOTTOM'],
    ['BORDER_BOTTOM_LEFT', 'BORDER_RIGHT_TOP'],
    ['BORDER_BOTTOM_CENTER', 'BORDER_RIGHT_MIDDLE'],
    ['BORDER_BOTTOM_RIGHT', 'BORDER_RIGHT_BOTTOM'],
    ['INSIDE_TOP_CENTER', 'INSIDE_MIDDLE_LEFT'],
    ['INSIDE_TOP_RIGHT', 'INSIDE_BOTTOM_LEFT'],
    ['INSIDE_MIDDLE_RIGHT', 'INSIDE_BOTTOM_CENTER'],
  ];
  const map = new Map<Position, Position>();
  for (const [a, b] of pairs) {
    map.set(positionFromString(a), positionFromString(b));
    map.set(positionFromString(b), positionFromString(a));
  }
  return map;
})();

/**
 * Go's `Position.Transposed`: a node label position reflected across the diagonal x = y. A
 * position on the diagonal (the corners inside, the middle, the unlocked ones) stays.
 */
export function transposed(position: Position): Position {
  return TRANSPOSED_PAIRS.get(position) ?? position;
}
