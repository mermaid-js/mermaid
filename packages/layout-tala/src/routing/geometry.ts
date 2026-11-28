// Ported from d2 d2layouts/d2talalayout/internal/routing/geometry.go (d2 411e9ce52): routing's
// own segment tests. `segmentIntersectsBox` here is routing's, with the `math.Min`/`math.Max`
// broad phase; layoutgraph has another one (node-routing.ts) that nodes use.

import type { Box } from '../geo/box.ts';
import type { Point } from '../geo/point.ts';
import { clipsBox } from '../layoutgraph/node-geometry.ts';

/** Go's routing `segmentIntersectsBox`: the segment crosses the closed box. */
export function segmentIntersectsBox(
  first: Point | undefined,
  second: Point | undefined,
  box: Box | undefined
): boolean {
  if (first === undefined || second === undefined || box?.topLeft === undefined) return false;
  const t = box.topLeft;
  const left = Math.min(t.x, t.x + box.width);
  const right = Math.max(t.x, t.x + box.width);
  const top = Math.min(t.y, t.y + box.height);
  const bottom = Math.max(t.y, t.y + box.height);
  if (
    Math.max(first.x, second.x) < left ||
    right < Math.min(first.x, second.x) ||
    Math.max(first.y, second.y) < top ||
    bottom < Math.min(first.y, second.y)
  ) {
    return false;
  }
  const contains = (p: Point) => left <= p.x && p.x <= right && top <= p.y && p.y <= bottom;
  if (contains(first) || contains(second)) return true;
  return clipsBox(first, second, { left, right, top, bottom });
}

/**
 * Go's routing `orientation` (named apart from layoutgraph's node `orientation`): positive for
 * a clockwise turn, negative for counter-clockwise.
 */
export function turnOrientation(first: Point, second: Point, third: Point): number {
  const firstSecondX = second.x - first.x;
  const firstSecondY = second.y - first.y;
  const firstThirdX = third.x - first.x;
  const firstThirdY = third.y - first.y;
  return firstSecondY * firstThirdX - firstSecondX * firstThirdY;
}

/** Go's `intersects`: the closed segments share a point. */
export function intersects(
  firstStart: Point,
  firstEnd: Point,
  secondStart: Point,
  secondEnd: Point
): boolean {
  const secondStartSide = turnOrientation(firstStart, firstEnd, secondStart);
  const secondEndSide = turnOrientation(firstStart, firstEnd, secondEnd);
  const firstStartSide = turnOrientation(secondStart, secondEnd, firstStart);
  const firstEndSide = turnOrientation(secondStart, secondEnd, firstEnd);
  if (secondStartSide === 0 && secondEndSide === 0 && firstStartSide === 0 && firstEndSide === 0) {
    return (
      closedIntervalsOverlap(firstStart.x, firstEnd.x, secondStart.x, secondEnd.x) &&
      closedIntervalsOverlap(firstStart.y, firstEnd.y, secondStart.y, secondEnd.y)
    );
  }
  return (
    straddlesLine(secondStartSide, secondEndSide) && straddlesLine(firstStartSide, firstEndSide)
  );
}

function straddlesLine(first: number, second: number): boolean {
  return first === 0 || second === 0 || first < 0 !== second < 0;
}

function closedIntervalsOverlap(
  firstStart: number,
  firstEnd: number,
  secondStart: number,
  secondEnd: number
): boolean {
  const firstMin = Math.min(firstStart, firstEnd);
  const firstMax = Math.max(firstStart, firstEnd);
  const secondMin = Math.min(secondStart, secondEnd);
  const secondMax = Math.max(secondStart, secondEnd);
  return firstMin <= secondMax && secondMin <= firstMax;
}
