// Mermaid's own code, under the MIT License: see the NOTICE file.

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
 * How far outside its box TALA leaves an end it traced to a shape's outline: a diamond's vertex
 * and a cloud's tip come out a pixel past the box, because TALA's sizes and positions are whole
 * numbers and the outline is not. Such an end is put back on the side; one further out is not
 * a rounding and stays.
 */
const REACH = 2;

const clamp = (v: number, low: number, high: number): number => Math.min(Math.max(v, low), high);

/**
 * `p`, the end of a segment that runs to `next`, moved onto the box along that segment when it
 * lies outside the box by at most {@link REACH}: an orthogonal segment stays orthogonal, so
 * only the coordinate it runs along changes; a slanted one is clamped on both axes.
 */
function snapped(b: EndBox, p: Point, next: Point): Point {
  const along = p.y === next.y ? 'x' : undefined;
  const down = p.x === next.x && along === undefined;
  const x = down ? p.x : clamp(p.x, b.x, b.x + b.width);
  const y = along === 'x' ? p.y : clamp(p.y, b.y, b.y + b.height);
  if (Math.abs(x - p.x) > REACH || Math.abs(y - p.y) > REACH) return p;
  return x === p.x && y === p.y ? p : { x, y };
}

/** `points` with the end at `index` snapped onto `b`. */
function snapEnd(points: readonly Point[], index: number, b: EndBox | undefined): readonly Point[] {
  if (b === undefined) return points;
  const at = points.at(index) as Point;
  const to = snapped(b, at, points.at(index === 0 ? 1 : -2) as Point);
  if (to === at) return points;
  const out = [...points];
  out[(index + points.length) % points.length] = to;
  return out;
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
  const first = from === undefined ? points : startOnBox(points, from);
  const out =
    to === undefined || !inside(to, first.at(-1) as Point)
      ? first
      : [...startOnBox([...first].reverse(), to)].reverse();
  return snapEnd(snapEnd(out, 0, from), -1, to);
}
