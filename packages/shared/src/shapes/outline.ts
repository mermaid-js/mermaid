/**
 * v12's arc outlines: its cloud (`cloud.ts` under `rendering-util/rendering-elements/shapes/`)
 * as absolute elliptical arcs, the helper mindmap builds its bang with, and the box an outline
 * covers. v12 drew each path from the top-left corner of its `w` × `h` frame and sized
 * the node from the drawn path's `getBBox()` (`updateNodeBounds`), so the arcs bulge out of the
 * frame and the node is that bulging box. Mindmap sizes its cloud and bang nodes with
 * {@link outlineBox} and draws the same arcs; flowchart's cloud (`extended.ts`) does too, and
 * ends edges on the arcs through {@link outlinePoints}.
 *
 * The numbers here are v12's proportions of the frame and the arc geometry of SVG's elliptical
 * arc (SVG 1.1 appendix F.6), not lengths; mindmap's `layout-literals.spec.ts` never read them.
 */

import { ellipseOf, pointAt } from '@mermaid-js/core/svg/arc';

export interface Point {
  readonly x: number;
  readonly y: number;
}

/** An SVG elliptical arc to an absolute end point (`A rx ry rotation large sweep x y`). */
export interface OutlineArc {
  readonly rx: number;
  readonly ry: number;
  /** x-axis rotation, in degrees. */
  readonly rotation: number;
  readonly large: boolean;
  readonly sweep: boolean;
  readonly x: number;
  readonly y: number;
}

/** A closed path: `M start`, the arcs, `Z` (the last arc ends at `start`). */
export interface Outline {
  readonly start: Point;
  readonly arcs: readonly OutlineArc[];
}

export interface Box {
  readonly x0: number;
  readonly y0: number;
  readonly x1: number;
  readonly y1: number;
}

/** `[rx, ry, rotation, dx, dy]`: one relative arc of v12's path. */
export type Step = readonly [number, number, number, number, number];

/** v12's relative arcs from the frame's top-left corner, made absolute in a frame centred at 0. */
export function fromCorner(w: number, h: number, sweep: boolean, steps: readonly Step[]): Outline {
  const start = { x: -w / 2, y: -h / 2 };
  let { x, y } = start;
  const arcs = steps.map(([rx, ry, rotation, dx, dy]) => {
    x += dx;
    y += dy;
    return { rx, ry, rotation, large: false, sweep, x, y };
  });
  return { start, arcs };
}

/** `cloud.ts`: ten arcs round a `w` × `h` frame, radii in proportion to `w`. */
export function cloudOutline(w: number, h: number): Outline {
  const r1 = 0.15 * w;
  const r2 = 0.25 * w;
  const r3 = 0.35 * w;
  const r4 = 0.2 * w;
  return fromCorner(w, h, true, [
    [r1, r1, 0, w * 0.25, -w * 0.1],
    [r3, r3, 1, w * 0.4, -w * 0.1],
    [r2, r2, 1, w * 0.35, w * 0.2],
    [r1, r1, 1, w * 0.15, h * 0.35],
    [r4, r4, 1, -w * 0.15, h * 0.65],
    [r2, r1, 1, -w * 0.25, w * 0.15],
    [r3, r3, 1, -w * 0.5, 0],
    [r1, r1, 1, -w * 0.25, -w * 0.15],
    [r1, r1, 1, -w * 0.1, -h * 0.35],
    [r4, r4, 1, w * 0.1, -h * 0.65],
  ]);
}

const TAU = 2 * Math.PI;

/**
 * The box an arc from `from` covers: its end points and the extremes of its ellipse that lie on
 * it, with radii too small for the chord scaled up and a zero radius drawn as a line (F.6.6).
 */
export function arcBox(from: Point, a: OutlineArc): Box {
  const box = { x0: Math.min(from.x, a.x), y0: Math.min(from.y, a.y) };
  const out = { ...box, x1: Math.max(from.x, a.x), y1: Math.max(from.y, a.y) };
  const e = ellipseOf(from, a);
  if (e === undefined) return out;
  const { rx, ry, cos, sin, t1, dt } = e;
  const on = (t: number): boolean => {
    const along = ((((t - t1) * Math.sign(dt)) % TAU) + TAU) % TAU;
    return along <= Math.abs(dt);
  };
  const tx = Math.atan2(-ry * sin, rx * cos);
  const ty = Math.atan2(ry * cos, rx * sin);
  for (const t of [tx, tx + Math.PI, ty, ty + Math.PI]) {
    if (!on(t)) continue;
    const p = pointAt(e, t);
    out.x0 = Math.min(out.x0, p.x);
    out.x1 = Math.max(out.x1, p.x);
    out.y0 = Math.min(out.y0, p.y);
    out.y1 = Math.max(out.y1, p.y);
  }
  return out;
}

/**
 * A closed outline as flat polygon coordinates `[x0, y0, x1, y1, …]`, shifted by `(dx, dy)`:
 * each arc in `steps` straight pieces, ending on its end point, so the last point is the start.
 */
export function outlinePoints(o: Outline, steps: number, dx = 0, dy = 0): number[] {
  const out: number[] = [];
  let at = o.start;
  for (const a of o.arcs) {
    const e = ellipseOf(at, a);
    for (let k = 1; e !== undefined && k < steps; k++) {
      const p = pointAt(e, e.t1 + (e.dt * k) / steps);
      out.push(p.x + dx, p.y + dy);
    }
    out.push(a.x + dx, a.y + dy);
    at = a;
  }
  return out;
}

/** The box a closed outline covers. */
export function outlineBox(o: Outline): Box {
  let box: Box = { x0: o.start.x, y0: o.start.y, x1: o.start.x, y1: o.start.y };
  let at = o.start;
  for (const a of o.arcs) {
    const b = arcBox(at, a);
    box = {
      x0: Math.min(box.x0, b.x0),
      y0: Math.min(box.y0, b.y0),
      x1: Math.max(box.x1, b.x1),
      y1: Math.max(box.y1, b.y1),
    };
    at = a;
  }
  return box;
}
