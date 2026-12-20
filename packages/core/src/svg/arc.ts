/**
 * SVG 1.1 elliptical arc geometry (F.6.5–F.6.6): endpoint-to-centre conversion and sampling.
 */

export interface ArcPoint {
  readonly x: number;
  readonly y: number;
}

/** An SVG elliptical arc segment's parameters, matching the `A` path command. */
export interface ArcSegment {
  readonly rx: number;
  readonly ry: number;
  readonly rotation: number;
  readonly large: boolean;
  readonly sweep: boolean;
  readonly x: number;
  readonly y: number;
}

/** An arc's ellipse in SVG's centre form (F.6.5): its centre, radii, turn, start angle and sweep. */
export interface ArcEllipse {
  readonly cx: number;
  readonly cy: number;
  readonly rx: number;
  readonly ry: number;
  readonly cos: number;
  readonly sin: number;
  readonly t1: number;
  readonly dt: number;
}

const TAU = 2 * Math.PI;

/** The signed angle from `(ux, uy)` to `(vx, vy)`. */
const signedAngle = (ux: number, uy: number, vx: number, vy: number): number =>
  Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy);

/**
 * The ellipse an arc from `from` runs on, with radii too small for the chord scaled up (F.6.6);
 * `undefined` where the arc degenerates to a line (zero radius or coinciding endpoints).
 */
export function ellipseOf(from: ArcPoint, a: ArcSegment): ArcEllipse | undefined {
  let rx = Math.abs(a.rx);
  let ry = Math.abs(a.ry);
  if (rx === 0 || ry === 0 || (from.x === a.x && from.y === a.y)) return undefined;
  const phi = (a.rotation * Math.PI) / 180;
  const cos = Math.cos(phi);
  const sin = Math.sin(phi);
  const hx = (from.x - a.x) / 2;
  const hy = (from.y - a.y) / 2;
  const x1 = cos * hx + sin * hy;
  const y1 = -sin * hx + cos * hy;
  const lambda = (x1 * x1) / (rx * rx) + (y1 * y1) / (ry * ry);
  if (lambda > 1) {
    rx *= Math.sqrt(lambda);
    ry *= Math.sqrt(lambda);
  }
  const num = rx * rx * ry * ry - rx * rx * y1 * y1 - ry * ry * x1 * x1;
  const den = rx * rx * y1 * y1 + ry * ry * x1 * x1;
  const k = (a.large === a.sweep ? -1 : 1) * Math.sqrt(den === 0 ? 0 : Math.max(0, num / den));
  const cx1 = (k * rx * y1) / ry;
  const cy1 = (-k * ry * x1) / rx;
  const cx = cos * cx1 - sin * cy1 + (from.x + a.x) / 2;
  const cy = sin * cx1 + cos * cy1 + (from.y + a.y) / 2;
  const t1 = signedAngle(1, 0, (x1 - cx1) / rx, (y1 - cy1) / ry);
  let dt = signedAngle((x1 - cx1) / rx, (y1 - cy1) / ry, (-x1 - cx1) / rx, (-y1 - cy1) / ry);
  if (!a.sweep && dt > 0) dt -= TAU;
  if (a.sweep && dt < 0) dt += TAU;
  return { cx, cy, rx, ry, cos, sin, t1, dt };
}

/** The point of the ellipse at angle `t`. */
export const pointAt = ({ cx, cy, rx, ry, cos, sin }: ArcEllipse, t: number): ArcPoint => ({
  x: cx + rx * cos * Math.cos(t) - ry * sin * Math.sin(t),
  y: cy + rx * sin * Math.cos(t) + ry * cos * Math.sin(t),
});

/**
 * Samples an SVG elliptical arc from `from` into `steps` line endpoints, omitting `from` and
 * ending on `(a.x, a.y)`. Returns `[]` when the endpoints coincide.
 */
export function sampleArc(from: ArcPoint, a: ArcSegment, steps: number): ArcPoint[] {
  if (from.x === a.x && from.y === a.y) return [];
  const e = ellipseOf(from, a);
  const pts: ArcPoint[] = [];
  for (let k = 1; e !== undefined && k < steps; k++) {
    pts.push(pointAt(e, e.t1 + (e.dt * k) / steps));
  }
  pts.push({ x: a.x, y: a.y });
  return pts;
}
