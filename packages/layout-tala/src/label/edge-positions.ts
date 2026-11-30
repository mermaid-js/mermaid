// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from d2 (lib/label/label.go), Copyright 2022 Terrastruct Inc.

// Ported from d2 lib/label/label.go (d2 411e9ce52): `IsOnEdge`, `Mirrored`,
// `GetPointOnRoute` and `chopPrecision`, what edge labels need, with the named positions an edge
// label takes, and `IsEdgePosition` (#1475). The names and `IsUnlocked` are in position.ts;
// `IsOutside`, `IsBorder` and `GetPointOnBox` are in geometry.ts.

import { newPoint } from '../geo/point.ts';
import type { Point } from '../geo/point.ts';
import { pointAtDistance, routeLength } from '../geo/route.ts';
import { getUnitNormalVector } from '../geo/vector.ts';
import { round } from '../go-math/index.ts';
import { PADDING, positionFromString, UNSET } from './position.ts';
import type { Position } from './position.ts';

const p = positionFromString;

export const OUTSIDE_TOP_LEFT = p('OUTSIDE_TOP_LEFT');
export const OUTSIDE_TOP_CENTER = p('OUTSIDE_TOP_CENTER');
export const OUTSIDE_TOP_RIGHT = p('OUTSIDE_TOP_RIGHT');
export const OUTSIDE_BOTTOM_LEFT = p('OUTSIDE_BOTTOM_LEFT');
export const OUTSIDE_BOTTOM_CENTER = p('OUTSIDE_BOTTOM_CENTER');
export const OUTSIDE_BOTTOM_RIGHT = p('OUTSIDE_BOTTOM_RIGHT');
export const INSIDE_MIDDLE_LEFT = p('INSIDE_MIDDLE_LEFT');
export const INSIDE_MIDDLE_CENTER = p('INSIDE_MIDDLE_CENTER');
export const INSIDE_MIDDLE_RIGHT = p('INSIDE_MIDDLE_RIGHT');
export const UNLOCKED_TOP = p('UNLOCKED_TOP');
export const UNLOCKED_MIDDLE = p('UNLOCKED_MIDDLE');
export const UNLOCKED_BOTTOM = p('UNLOCKED_BOTTOM');

/** Go's `label.LEFT_LABEL_POSITION`, `CENTER_LABEL_POSITION` and `RIGHT_LABEL_POSITION`. */
const LEFT_LABEL_POSITION = 1.0 / 4.0;
const CENTER_LABEL_POSITION = 2.0 / 4.0;
const RIGHT_LABEL_POSITION = 3.0 / 4.0;

/** Go's `Position.IsOnEdge`: the positions whose label sits on the edge's line. */
export function isOnEdge(position: Position): boolean {
  return (
    position === INSIDE_MIDDLE_LEFT ||
    position === INSIDE_MIDDLE_CENTER ||
    position === INSIDE_MIDDLE_RIGHT ||
    position === UNLOCKED_MIDDLE
  );
}

/** The pairs `Mirrored` maps onto each other; a position paired with itself maps to itself. */
const MIRRORED_PAIRS: ReadonlyMap<Position, Position> = (() => {
  const pairs: [string, string][] = [
    ['OUTSIDE_TOP_LEFT', 'OUTSIDE_BOTTOM_RIGHT'],
    ['OUTSIDE_TOP_CENTER', 'OUTSIDE_BOTTOM_CENTER'],
    ['OUTSIDE_TOP_RIGHT', 'OUTSIDE_BOTTOM_LEFT'],
    ['OUTSIDE_LEFT_TOP', 'OUTSIDE_RIGHT_BOTTOM'],
    ['OUTSIDE_LEFT_MIDDLE', 'OUTSIDE_RIGHT_MIDDLE'],
    ['OUTSIDE_LEFT_BOTTOM', 'OUTSIDE_RIGHT_TOP'],
    ['INSIDE_TOP_LEFT', 'INSIDE_BOTTOM_RIGHT'],
    ['INSIDE_TOP_CENTER', 'INSIDE_BOTTOM_CENTER'],
    ['INSIDE_TOP_RIGHT', 'INSIDE_BOTTOM_LEFT'],
    ['INSIDE_MIDDLE_LEFT', 'INSIDE_MIDDLE_RIGHT'],
    ['INSIDE_MIDDLE_CENTER', 'INSIDE_MIDDLE_CENTER'],
    ['BORDER_TOP_LEFT', 'BORDER_BOTTOM_RIGHT'],
    ['BORDER_TOP_CENTER', 'BORDER_BOTTOM_CENTER'],
    ['BORDER_TOP_RIGHT', 'BORDER_BOTTOM_LEFT'],
    ['BORDER_LEFT_TOP', 'BORDER_RIGHT_BOTTOM'],
    ['BORDER_LEFT_MIDDLE', 'BORDER_RIGHT_MIDDLE'],
    ['BORDER_LEFT_BOTTOM', 'BORDER_RIGHT_TOP'],
    ['UNLOCKED_TOP', 'UNLOCKED_BOTTOM'],
    ['UNLOCKED_MIDDLE', 'UNLOCKED_MIDDLE'],
  ];
  const map = new Map<Position, Position>();
  for (const [a, b] of pairs) {
    map.set(p(a), p(b));
    map.set(p(b), p(a));
  }
  return map;
})();

/** Go's `Position.Mirrored`: the position reflected through the centre; `Unset` otherwise. */
export function mirrored(position: Position): Position {
  return MIRRORED_PAIRS.get(position) ?? UNSET;
}

/**
 * Go's `chopPrecision`: to float32 precision, then rounded to a whole number, without a
 * negative zero. d2 has this function twice, in `lib/label` and in `lib/svg` (`svg/path.ts`),
 * and `lib/label` does not import `lib/svg`: the port keeps both, as Go does.
 */
function chopPrecision(f: number): number {
  const result = round(Math.fround(f * 10000) / 10000);
  return result === 0 ? 0 : result;
}

/** How a position on a route is found: the distance along it and the side it is offset to. */
interface RoutePlacement {
  /** The fraction of the route's length, or `unlocked` for the label's own percentage. */
  readonly along: number | 'unlocked';
  /** `top` flips the normal; `bottom` keeps it; `on` puts the label on the line. */
  readonly side: 'top' | 'bottom' | 'on';
}

const ROUTE_PLACEMENTS: ReadonlyMap<Position, RoutePlacement> = new Map([
  [INSIDE_MIDDLE_LEFT, { along: LEFT_LABEL_POSITION, side: 'on' }],
  [INSIDE_MIDDLE_CENTER, { along: CENTER_LABEL_POSITION, side: 'on' }],
  [INSIDE_MIDDLE_RIGHT, { along: RIGHT_LABEL_POSITION, side: 'on' }],
  [OUTSIDE_TOP_LEFT, { along: LEFT_LABEL_POSITION, side: 'top' }],
  [OUTSIDE_TOP_CENTER, { along: CENTER_LABEL_POSITION, side: 'top' }],
  [OUTSIDE_TOP_RIGHT, { along: RIGHT_LABEL_POSITION, side: 'top' }],
  [OUTSIDE_BOTTOM_LEFT, { along: LEFT_LABEL_POSITION, side: 'bottom' }],
  [OUTSIDE_BOTTOM_CENTER, { along: CENTER_LABEL_POSITION, side: 'bottom' }],
  [OUTSIDE_BOTTOM_RIGHT, { along: RIGHT_LABEL_POSITION, side: 'bottom' }],
  [UNLOCKED_TOP, { along: 'unlocked', side: 'top' }],
  [UNLOCKED_MIDDLE, { along: 'unlocked', side: 'on' }],
  [UNLOCKED_BOTTOM, { along: 'unlocked', side: 'bottom' }],
] as const);

/**
 * Go's `Position.GetPointOnRoute`: the top-left of a `width` by `height` label at `position`
 * on `route`, and the index of the route segment it is on. A position that is not an edge
 * position gives `undefined` and -1.
 *
 * Go's offset cases declare `basePoint, index :=` inside the case, which shadows the returned
 * index: for them the index returned is 0. The port keeps that.
 */
export function getPointOnRoute(
  position: Position,
  route: readonly Point[],
  strokeWidth: number,
  labelPercentage: number,
  width: number,
  height: number
): { point: Point | undefined; index: number } {
  const placement = ROUTE_PLACEMENTS.get(position);
  if (placement === undefined) return { point: undefined, index: -1 };
  const totalLength = routeLength(route);
  const fraction = placement.along === 'unlocked' ? labelPercentage : placement.along;
  const at = pointAtDistance(route, fraction * totalLength);
  let labelCenter = at.point;
  let index = at.index;
  if (placement.side !== 'on') {
    const start = route[at.index] as Point;
    const end = route[at.index + 1] as Point;
    const normal = getUnitNormalVector(start.x, start.y, end.x, end.y);
    let normalX = normal.x;
    let normalY = normal.y;
    if (placement.side === 'top') {
      normalX *= -1;
      normalY *= -1;
    }
    const offsetX = strokeWidth / 2 + PADDING + width / 2;
    const offsetY = strokeWidth / 2 + PADDING + height / 2;
    labelCenter = newPoint(labelCenter.x + normalX * offsetX, labelCenter.y + normalY * offsetY);
    index = 0;
  }
  // From the centre to the top-left.
  labelCenter.x = chopPrecision(labelCenter.x - width / 2);
  labelCenter.y = chopPrecision(labelCenter.y - height / 2);
  return { point: labelCenter, index };
}

/**
 * Go's `Position.IsEdgePosition` (#1475): the positions an edge's label may take, on or beside
 * its route.
 */
export function isEdgePosition(position: Position): boolean {
  return (
    position === OUTSIDE_TOP_LEFT ||
    position === OUTSIDE_TOP_CENTER ||
    position === OUTSIDE_TOP_RIGHT ||
    position === INSIDE_MIDDLE_LEFT ||
    position === INSIDE_MIDDLE_CENTER ||
    position === INSIDE_MIDDLE_RIGHT ||
    position === OUTSIDE_BOTTOM_LEFT ||
    position === OUTSIDE_BOTTOM_CENTER ||
    position === OUTSIDE_BOTTOM_RIGHT ||
    position === UNLOCKED_TOP ||
    position === UNLOCKED_MIDDLE ||
    position === UNLOCKED_BOTTOM
  );
}
