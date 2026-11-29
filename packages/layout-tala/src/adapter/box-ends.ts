// The Mermaid adapter's edge ends: each one on the side of its node's box. Not from TALA.
//
// TALA ends a route on the outline of its own shape (`TraceEdgesToShapeBorder`): on the
// ellipse of an `Oval`, the curve of a `Cylinder`. A Mermaid renderer draws its own outline in
// the box and moves an end from the box's side to that outline (flowchart's `inset`). Where the
// two outlines differ (a stadium laid out as an `Oval`), an end TALA left on its ellipse would
// stop short of the stadium or inside it. So the out pass puts such an end back on the box: the
// route is cut where it enters the box, which leaves the end on a side and keeps the direction
// of its last segment (D785).

import type { Point } from '../geo/point.ts';

/** A node's box, as the out pass reads it. */
export interface EndBox {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** How far inside a side a point must be to count as inside the box, and not on its side. */
const ON_SIDE = 0.5;

const inside = (b: EndBox, p: Point): boolean =>
  p.x > b.x + ON_SIDE &&
  p.x < b.x + b.width - ON_SIDE &&
  p.y > b.y + ON_SIDE &&
  p.y < b.y + b.height - ON_SIDE;

/** Where the segment from `outer` (outside the box) to `inner` (inside it) enters the box. */
function entry(b: EndBox, outer: Point, inner: Point): Point {
  const dx = inner.x - outer.x;
  const dy = inner.y - outer.y;
  let t = 0;
  // Liang-Barsky: the entering parameter is the largest of each axis's entering one.
  const enter = (d: number, from: number, low: number, high: number): void => {
    if (d > 0) t = Math.max(t, (low - from) / d);
    else if (d < 0) t = Math.max(t, (high - from) / d);
  };
  enter(dx, outer.x, b.x, b.x + b.width);
  enter(dy, outer.y, b.y, b.y + b.height);
  return { x: outer.x + t * dx, y: outer.y + t * dy };
}

/** The route with its first end on the box's side, when TALA left it inside the box. */
function startOnBox(points: readonly Point[], b: EndBox): readonly Point[] {
  if (!inside(b, points[0] as Point)) return points;
  const k = points.findIndex((p) => !inside(b, p));
  if (k < 0) return points;
  const outer = points[k] as Point;
  return [entry(b, outer, points[k - 1] as Point), ...points.slice(k)];
}

/**
 * `points` with each end on the side of its box (`from`, `to`; none for a group's end, which
 * TALA ends on the group's side already).
 */
export function endsOnBoxes(
  points: readonly Point[],
  from: EndBox | undefined,
  to: EndBox | undefined
): readonly Point[] {
  const out = from === undefined ? points : startOnBox(points, from);
  if (to === undefined || !inside(to, out.at(-1) as Point)) return out;
  return [...startOnBox([...out].reverse(), to)].reverse();
}
