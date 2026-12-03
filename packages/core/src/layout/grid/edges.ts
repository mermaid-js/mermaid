/**
 * The `grid` engine's routes before its router (D871, ticket G2): a direct route at right angles
 * between the two boxes. Boxes in one row or column are joined straight across the gap; others
 * by a route that turns in the middle of the wider gap between them; an edge between a group and
 * a box inside it runs down to the group's bottom; a self-loop goes out of the right side and
 * back. Routes may still cross other boxes: routing around them is G3's
 * (mermaid-js/mermaid-v13#1651).
 */
import type { RoutePoint, Side } from '../types.ts';

/** A box by its sides. */
export interface Rect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** How far a self-loop reaches out of its box. */
const LOOP = 20;

export interface Route {
  points: number[];
  ports: { source: Side; target: Side };
}

const mid = (a: number, b: number): number => (a + b) / 2;

/** Out of `s`'s right side and back in below. */
function selfLoop(s: Rect): Route {
  const h = (s.y1 - s.y0) / 4;
  const y = mid(s.y0, s.y1);
  return {
    points: [s.x1, y - h, s.x1 + LOOP, y - h, s.x1 + LOOP, y + h, s.x1, y + h],
    ports: { source: 'right', target: 'right' },
  };
}

/** Boxes apart on both axes: out, across the middle of the wider gap, and in. */
function turning(s: Rect, t: Rect): Route {
  const right = t.x0 >= s.x1;
  const down = t.y0 >= s.y1;
  const gapX = right ? t.x0 - s.x1 : s.x0 - t.x1;
  const gapY = down ? t.y0 - s.y1 : s.y0 - t.y1;
  const sx = mid(s.x0, s.x1);
  const sy = mid(s.y0, s.y1);
  const tx = mid(t.x0, t.x1);
  const ty = mid(t.y0, t.y1);
  if (gapY >= gapX) {
    const [from, to] = down ? [s.y1, t.y0] : [s.y0, t.y1];
    const y = mid(from, to);
    return {
      points: [sx, from, sx, y, tx, y, tx, to],
      ports: down ? { source: 'bottom', target: 'top' } : { source: 'top', target: 'bottom' },
    };
  }
  const [from, to] = right ? [s.x1, t.x0] : [s.x0, t.x1];
  const x = mid(from, to);
  return {
    points: [from, sy, x, sy, x, ty, to, ty],
    ports: right ? { source: 'right', target: 'left' } : { source: 'left', target: 'right' },
  };
}

/** A route at right angles from box `s` to box `t` (the same box for a self-loop). */
export function route(s: Rect, t: Rect, loop: boolean): Route {
  if (loop) return selfLoop(s);
  const x0 = Math.max(s.x0, t.x0);
  const x1 = Math.min(s.x1, t.x1);
  const y0 = Math.max(s.y0, t.y0);
  const y1 = Math.min(s.y1, t.y1);
  const acrossX = x0 <= x1;
  const acrossY = y0 <= y1;
  if (acrossX && acrossY) {
    // One box holds the other (a group and its member): down to the bottom of the outer box.
    const x = mid(x0, x1);
    return { points: [x, s.y1, x, t.y1], ports: { source: 'bottom', target: 'bottom' } };
  }
  if (acrossX) {
    const x = mid(x0, x1);
    return t.y0 >= s.y1
      ? { points: [x, s.y1, x, t.y0], ports: { source: 'bottom', target: 'top' } }
      : { points: [x, s.y0, x, t.y1], ports: { source: 'top', target: 'bottom' } };
  }
  if (acrossY) {
    const y = mid(y0, y1);
    return t.x0 >= s.x1
      ? { points: [s.x1, y, t.x0, y], ports: { source: 'right', target: 'left' } }
      : { points: [s.x0, y, t.x1, y], ports: { source: 'left', target: 'right' } };
  }
  return turning(s, t);
}

/** Flat `[x, y, …]` as route points, each with the axis the route runs into it along. */
export function toRoute(p: readonly number[]): RoutePoint[] {
  const out: RoutePoint[] = [];
  for (let i = 0; i < p.length; i += 2) {
    // The first point takes the axis of the run that leaves it.
    const j = i === 0 ? 2 : i;
    out.push({ x: p[i]!, y: p[i + 1]!, axis: Math.abs(p[j - 2]! - p[j]!) < 0.01 ? 'v' : 'h' });
  }
  return out;
}
