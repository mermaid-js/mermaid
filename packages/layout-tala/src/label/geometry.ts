// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from d2 (lib/label/label.go), Copyright 2022 Terrastruct Inc.

// Ported from d2 lib/label/label.go (d2 411e9ce52): `IsOutside`, `IsBorder` and
// `GetPointOnBox`, what the container fit of the transaction layer (#1488) needs.

import type { Point } from '../geo/point.ts';
import { positionFromString } from './position.ts';
import type { Position } from './position.ts';

const p = positionFromString;

const OUTSIDE = new Set<Position>(
  [
    'OUTSIDE_TOP_LEFT',
    'OUTSIDE_TOP_CENTER',
    'OUTSIDE_TOP_RIGHT',
    'OUTSIDE_BOTTOM_LEFT',
    'OUTSIDE_BOTTOM_CENTER',
    'OUTSIDE_BOTTOM_RIGHT',
    'OUTSIDE_LEFT_TOP',
    'OUTSIDE_LEFT_MIDDLE',
    'OUTSIDE_LEFT_BOTTOM',
    'OUTSIDE_RIGHT_TOP',
    'OUTSIDE_RIGHT_MIDDLE',
    'OUTSIDE_RIGHT_BOTTOM',
  ].map(p)
);

const BORDER = new Set<Position>(
  [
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
  ].map(p)
);

/** Go's `Position.IsOutside`. */
export function isOutside(position: Position): boolean {
  return OUTSIDE.has(position);
}

/** Go's `Position.IsBorder`. */
export function isBorder(position: Position): boolean {
  return BORDER.has(position);
}

/** A placed box, as `GetPointOnBox` reads it. */
export interface LabelBox {
  readonly topLeft: Point;
  readonly width: number;
  readonly height: number;
}

type Axis = (box: LabelBox, center: number, padding: number, size: number) => number;

/** Where a label starts along one axis. `start` is the box's top-left on that axis. */
const before: Axis = (_b, _c, padding, size) => -(padding + size);
const startIn: Axis = (_b, _c, padding) => padding;
const endIn: (extent: (b: LabelBox) => number) => Axis = (extent) => (b, _c, padding, size) =>
  extent(b) - size - padding;
const after: (extent: (b: LabelBox) => number) => Axis = (extent) => (b, _c, padding) =>
  extent(b) + padding;
const onStart: Axis = (_b, _c, _p, size) => -(size / 2);
const onEnd: (extent: (b: LabelBox) => number) => Axis = (extent) => (b, _c, _p, size) =>
  extent(b) - size / 2;
const width = (b: LabelBox): number => b.width;
const height = (b: LabelBox): number => b.height;

/** Centred: the only case Go assigns instead of adding to the top-left. */
const CENTER = 'center';
type Placement = Axis | typeof CENTER;

/** For each position, the x and the y rule; Go's switch, case by case. */
const RULES: ReadonlyMap<Position, readonly [Placement, Placement]> = new Map([
  [p('OUTSIDE_TOP_LEFT'), [(_b, _c, padding) => -padding, before]],
  [p('OUTSIDE_TOP_CENTER'), [CENTER, before]],
  [p('OUTSIDE_TOP_RIGHT'), [endIn(width), before]],
  [p('OUTSIDE_LEFT_TOP'), [before, startIn]],
  [p('OUTSIDE_LEFT_MIDDLE'), [before, CENTER]],
  [p('OUTSIDE_LEFT_BOTTOM'), [before, endIn(height)]],
  [p('OUTSIDE_RIGHT_TOP'), [after(width), startIn]],
  [p('OUTSIDE_RIGHT_MIDDLE'), [after(width), CENTER]],
  [p('OUTSIDE_RIGHT_BOTTOM'), [after(width), endIn(height)]],
  [p('OUTSIDE_BOTTOM_LEFT'), [startIn, after(height)]],
  [p('OUTSIDE_BOTTOM_CENTER'), [CENTER, after(height)]],
  [p('OUTSIDE_BOTTOM_RIGHT'), [endIn(width), after(height)]],
  [p('INSIDE_TOP_LEFT'), [startIn, startIn]],
  [p('INSIDE_TOP_CENTER'), [CENTER, startIn]],
  [p('INSIDE_TOP_RIGHT'), [endIn(width), startIn]],
  [p('INSIDE_MIDDLE_LEFT'), [startIn, CENTER]],
  [p('INSIDE_MIDDLE_CENTER'), [CENTER, CENTER]],
  [p('INSIDE_MIDDLE_RIGHT'), [endIn(width), CENTER]],
  [p('INSIDE_BOTTOM_LEFT'), [startIn, endIn(height)]],
  [p('INSIDE_BOTTOM_CENTER'), [CENTER, endIn(height)]],
  [p('INSIDE_BOTTOM_RIGHT'), [endIn(width), endIn(height)]],
  [p('BORDER_TOP_LEFT'), [startIn, onStart]],
  [p('BORDER_TOP_CENTER'), [CENTER, onStart]],
  [p('BORDER_TOP_RIGHT'), [endIn(width), onStart]],
  [p('BORDER_LEFT_TOP'), [onStart, startIn]],
  [p('BORDER_LEFT_MIDDLE'), [onStart, CENTER]],
  [p('BORDER_LEFT_BOTTOM'), [onStart, endIn(height)]],
  [p('BORDER_RIGHT_TOP'), [onEnd(width), startIn]],
  [p('BORDER_RIGHT_MIDDLE'), [onEnd(width), CENTER]],
  [p('BORDER_RIGHT_BOTTOM'), [onEnd(width), endIn(height)]],
  [p('BORDER_BOTTOM_LEFT'), [startIn, onEnd(height)]],
  [p('BORDER_BOTTOM_CENTER'), [CENTER, onEnd(height)]],
  [p('BORDER_BOTTOM_RIGHT'), [endIn(width), onEnd(height)]],
]);

function place(
  rule: Placement,
  start: number,
  center: number,
  box: LabelBox,
  padding: number,
  size: number
): number {
  // Go adds the offset to the copied top-left (`p.X += …`), or assigns the centred value.
  if (rule === CENTER) return center - size / 2;
  return start + rule(box, center, padding, size);
}

/**
 * Go's `Position.GetPointOnBox`: the top-left of a `width` by `height` label at `position` on
 * `box`. A position without a rule (Unset, the unlocked ones) gives the box's top-left.
 */
export function getPointOnBox(
  position: Position,
  box: LabelBox,
  padding: number,
  labelWidth: number,
  labelHeight: number
): Point {
  const centerX = box.topLeft.x + box.width / 2;
  const centerY = box.topLeft.y + box.height / 2;
  const rule = RULES.get(position);
  if (rule === undefined) return { x: box.topLeft.x, y: box.topLeft.y };
  return {
    x: place(rule[0], box.topLeft.x, centerX, box, padding, labelWidth),
    y: place(rule[1], box.topLeft.y, centerY, box, padding, labelHeight),
  };
}
