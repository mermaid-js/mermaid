// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from d2 (lib/label/label.go), Copyright 2022 Terrastruct Inc.

// Ported from d2 lib/label/label.go (d2 411e9ce52): the label positions with Go's numbers
// (`nodeshape` keeps sets of them as bits), `FromString`, `String` and `IsUnlocked`.

/** Go's `label.PADDING`: the room between a node's border and a label outside it. */
export const PADDING = 5;

/** Go's `label.Position` names in `iota` order. `Unset` is 0 and its name is the empty string. */
const NAMES = [
  '',
  'OUTSIDE_TOP_LEFT',
  'OUTSIDE_TOP_CENTER',
  'OUTSIDE_TOP_RIGHT',
  'OUTSIDE_LEFT_TOP',
  'OUTSIDE_LEFT_MIDDLE',
  'OUTSIDE_LEFT_BOTTOM',
  'OUTSIDE_RIGHT_TOP',
  'OUTSIDE_RIGHT_MIDDLE',
  'OUTSIDE_RIGHT_BOTTOM',
  'OUTSIDE_BOTTOM_LEFT',
  'OUTSIDE_BOTTOM_CENTER',
  'OUTSIDE_BOTTOM_RIGHT',
  'INSIDE_TOP_LEFT',
  'INSIDE_TOP_CENTER',
  'INSIDE_TOP_RIGHT',
  'INSIDE_MIDDLE_LEFT',
  'INSIDE_MIDDLE_CENTER',
  'INSIDE_MIDDLE_RIGHT',
  'INSIDE_BOTTOM_LEFT',
  'INSIDE_BOTTOM_CENTER',
  'INSIDE_BOTTOM_RIGHT',
  'BORDER_TOP_LEFT',
  'BORDER_TOP_CENTER',
  'BORDER_TOP_RIGHT',
  'BORDER_LEFT_TOP',
  'BORDER_LEFT_MIDDLE',
  'BORDER_LEFT_BOTTOM',
  'BORDER_RIGHT_TOP',
  'BORDER_RIGHT_MIDDLE',
  'BORDER_RIGHT_BOTTOM',
  'BORDER_BOTTOM_LEFT',
  'BORDER_BOTTOM_CENTER',
  'BORDER_BOTTOM_RIGHT',
  'UNLOCKED_TOP',
  'UNLOCKED_MIDDLE',
  'UNLOCKED_BOTTOM',
] as const;

/** Go's `label.Position`: an index into the names above. */
export type Position = number;

export const UNSET: Position = 0;
const UNLOCKED_TOP: Position = NAMES.indexOf('UNLOCKED_TOP');

/** Go's `label.FromString`: an unknown name is `Unset`. */
export function positionFromString(name: string): Position {
  const index = (NAMES as readonly string[]).indexOf(name);
  return index === -1 ? UNSET : index;
}

/** Go's `Position.String`. */
export function positionString(position: Position): string {
  return NAMES[position] ?? '';
}

/** Go's `Position.IsUnlocked`. */
export function isUnlocked(position: Position): boolean {
  return position >= UNLOCKED_TOP && position < NAMES.length;
}
