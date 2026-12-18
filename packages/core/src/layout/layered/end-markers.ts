import type { EndMarker, Point, RoutePoint, Side } from '../types.ts';

/** The axis a side faces along, and which way is out of the box. */
export const OUTWARD: Readonly<Record<Side, { axis: 'x' | 'y'; sign: 1 | -1 }>> = {
  top: { axis: 'y', sign: -1 },
  bottom: { axis: 'y', sign: 1 },
  left: { axis: 'x', sign: -1 },
  right: { axis: 'x', sign: 1 },
};

/** A box: left, top, right, bottom. */
export interface Rect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/**
 * The box a marker at the end `points[0]` is drawn in (`LayoutEdge.startMarker`, #201): out along
 * the first leg (its own direction on straight routes, else straight `out` of the end's side),
 * `marker.width` across, centred on the line.
 */
export function markerRect(
  points: readonly RoutePoint[],
  out: { axis: 'x' | 'y'; sign: 1 | -1 },
  marker: EndMarker,
  straight: boolean
): Rect {
  const a = points[0]!;
  const b = points[1] ?? a;
  const len = Math.hypot(b.x - a.x, b.y - a.y);
  let dx = out.axis === 'x' ? out.sign : 0;
  let dy = out.axis === 'y' ? out.sign : 0;
  if (straight && len > 0) {
    dx = (b.x - a.x) / len;
    dy = (b.y - a.y) / len;
  }
  const ex = dx * marker.length;
  const ey = dy * marker.length;
  const px = Math.abs((dy * marker.width) / 2);
  const py = Math.abs((dx * marker.width) / 2);
  return {
    x0: a.x + Math.min(0, ex) - px,
    y0: a.y + Math.min(0, ey) - py,
    x1: a.x + Math.max(0, ex) + px,
    y1: a.y + Math.max(0, ey) + py,
  };
}

/** The box of size `s` centred on `c`. */
export function rectOf(c: Point, s: { width: number; height: number }): Rect {
  return {
    x0: c.x - s.width / 2,
    y0: c.y - s.height / 2,
    x1: c.x + s.width / 2,
    y1: c.y + s.height / 2,
  };
}

/** Overlap by more than float noise; boxes that share an edge are clear. */
export function hits(a: Rect, b: Rect): boolean {
  const e = 1e-6;
  return a.x0 < b.x1 - e && b.x0 < a.x1 - e && a.y0 < b.y1 - e && b.y0 < a.y1 - e;
}
