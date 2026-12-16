/**
 * A block's outline as plain data (D446's geometry half), in the block's own frame: about its
 * centre, y down. Four kinds cover every block shape:
 *
 * - `rect`: a `width × height` box with corners rounded by `rx` (square, round, subroutine,
 *   stadium with `rx = height / 2`, composite);
 * - `polygon`: the points in order (diamond, hexagon, odd, lean, trapezoids, block arrow);
 * - `ellipse`: `rx × ry` (circle, double circle's outer ring);
 * - `cylinder`: a `width × height` box whose top and bottom are half-ellipses `ry` deep.
 *
 * {@link clipOutline} is where a ray from the centre leaves the outline: edges are clipped there
 * (D441). {@link outlineDistance} is how far a point is from the outline, for the invariants.
 */
import { boxExit } from '@mermaid-js/core/layout/box-exit';
import { roundedPolygon } from '@mermaid-js/shared/shapes/kit';

export interface Point {
  readonly x: number;
  readonly y: number;
}

export type Outline =
  | { readonly kind: 'rect'; readonly width: number; readonly height: number; readonly rx: number }
  | {
      readonly kind: 'polygon';
      readonly points: readonly Point[];
      readonly r?: number;
      /** Precomputed rounded edge points for `r > 0`, built once by `leaf.ts`. */
      readonly rounded?: readonly Point[];
    }
  | { readonly kind: 'ellipse'; readonly rx: number; readonly ry: number }
  | {
      readonly kind: 'cylinder';
      readonly width: number;
      readonly height: number;
      readonly ry: number;
    };

/** The polygon's edge points, rounding corners by `r` via the shared `roundedPolygon` (D909). */
function polyPoints(o: Extract<Outline, { kind: 'polygon' }>): readonly Point[] {
  if (o.rounded) return o.rounded;
  if (!(o.r && o.r > 0) || o.points.length < 3) return o.points;
  const flat: number[] = [];
  for (const p of o.points) flat.push(p.x, p.y);
  const rounded = roundedPolygon(flat, o.r);
  const out: Point[] = [];
  for (let i = 0; i + 1 < rounded.length; i += 2) out.push({ x: rounded[i]!, y: rounded[i + 1]! });
  return out;
}

/** The outline's extent about the centre: `[minX, minY, maxX, maxY]`. */
export function outlineExtent(o: Outline): [number, number, number, number] {
  switch (o.kind) {
    case 'rect':
    case 'cylinder':
      return [-o.width / 2, -o.height / 2, o.width / 2, o.height / 2];
    case 'ellipse':
      return [-o.rx, -o.ry, o.rx, o.ry];
    case 'polygon': {
      let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
      for (const p of o.points) {
        x0 = Math.min(x0, p.x);
        y0 = Math.min(y0, p.y);
        x1 = Math.max(x1, p.x);
        y1 = Math.max(y1, p.y);
      }
      return o.points.length > 0 ? [x0, y0, x1, y1] : [0, 0, 0, 0];
    }
  }
}

/** How far along the unit ray `(dx, dy)` from the centre it leaves an ellipse about `(0, cy)`. */
function ellipseExit(rx: number, ry: number, cy: number, dx: number, dy: number): number {
  if (rx <= 0 || ry <= 0) return 0;
  // (t·dx / rx)² + ((t·dy − cy) / ry)² = 1, the larger root.
  const a = (dx / rx) ** 2 + (dy / ry) ** 2;
  const b = (-2 * dy * cy) / (ry * ry);
  const c = (cy / ry) ** 2 - 1;
  const disc = b * b - 4 * a * c;
  return disc < 0 ? 0 : Math.max(0, (-b + Math.sqrt(disc)) / (2 * a));
}

/** The farthest crossing of the unit ray `(dx, dy)` with the polygon's sides. */
function polygonExit(points: readonly Point[], dx: number, dy: number): number {
  let best = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i]!;
    const b = points[(i + 1) % points.length]!;
    const ex = b.x - a.x;
    const ey = b.y - a.y;
    const den = dx * ey - dy * ex;
    if (den === 0) continue;
    const t = (a.x * ey - a.y * ex) / den;
    const u = (a.x * dy - a.y * dx) / den;
    if (t > best && u >= 0 && u <= 1) best = t;
  }
  return best;
}

/** A rounded box: the box's exit, pulled in onto the corner's circle when it lands in one. */
function roundedExit(w: number, h: number, rx: number, dx: number, dy: number): number {
  const hw = w / 2;
  const hh = h / 2;
  const t = boxExit(hw, hh, dx, dy);
  const r = Math.min(rx, hw, hh);
  if (r <= 0) return t;
  const x = Math.abs(t * dx);
  const y = Math.abs(t * dy);
  if (x <= hw - r || y <= hh - r) return t;
  // The ray through the corner circle about (hw − r, hh − r): the larger root.
  const cx = hw - r;
  const cy = hh - r;
  const ax = Math.abs(dx);
  const ay = Math.abs(dy);
  const b = -2 * (ax * cx + ay * cy);
  const c = cx * cx + cy * cy - r * r;
  const disc = b * b - 4 * c;
  return disc < 0 ? t : (-b + Math.sqrt(disc)) / 2;
}

/**
 * Where the ray from the centre towards `(dx, dy)` (any length) leaves the outline, in the
 * block's frame. A zero direction, or an outline with no area, gives the centre.
 */
export function clipOutline(o: Outline, dx: number, dy: number): Point {
  const len = Math.hypot(dx, dy);
  if (!(len > 0)) return { x: 0, y: 0 };
  const ux = dx / len;
  const uy = dy / len;
  let t: number;
  switch (o.kind) {
    case 'rect':
      t = roundedExit(o.width, o.height, o.rx, ux, uy);
      break;
    case 'ellipse':
      t = ellipseExit(o.rx, o.ry, 0, ux, uy);
      break;
    case 'polygon': {
      const pts = polyPoints(o);
      t = pts.length >= 3 ? polygonExit(pts, ux, uy) : 0;
      break;
    }
    case 'cylinder': {
      const ry = Math.min(o.ry, o.height / 2);
      const body = boxExit(o.width / 2, o.height / 2 - ry, ux, uy);
      const capY = o.height / 2 - ry;
      t = Math.max(
        body,
        ellipseExit(o.width / 2, ry, -capY, ux, uy),
        ellipseExit(o.width / 2, ry, capY, ux, uy)
      );
      break;
    }
  }
  return Number.isFinite(t) ? { x: t * ux, y: t * uy } : { x: 0, y: 0 };
}

const segmentDistance = (p: Point, a: Point, b: Point): number => {
  const ex = b.x - a.x;
  const ey = b.y - a.y;
  const l2 = ex * ex + ey * ey;
  const k = l2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * ex + (p.y - a.y) * ey) / l2));
  return Math.hypot(p.x - a.x - k * ex, p.y - a.y - k * ey);
};

/** The signed distance from a rounded box's edge: negative inside. */
function roundedSigned(w: number, h: number, rx: number, p: Point): number {
  const r = Math.max(0, Math.min(rx, w / 2, h / 2));
  const qx = Math.abs(p.x) - (w / 2 - r);
  const qy = Math.abs(p.y) - (h / 2 - r);
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
}

/** The signed distance from an ellipse about `(0, cy)`, to first order: negative inside. */
function ellipseSigned(rx: number, ry: number, cy: number, p: Point): number {
  if (rx <= 0 || ry <= 0) return Math.hypot(p.x, p.y - cy);
  const k = Math.hypot(p.x / rx, (p.y - cy) / ry);
  return (k - 1) * Math.min(rx, ry);
}

/**
 * How far `p` (in the block's frame) is from the outline. For an ellipse it is first order,
 * exact on the outline itself, which is what the invariants ask.
 */
export function outlineDistance(o: Outline, p: Point): number {
  switch (o.kind) {
    case 'rect':
      return Math.abs(roundedSigned(o.width, o.height, o.rx, p));
    case 'ellipse':
      return Math.abs(ellipseSigned(o.rx, o.ry, 0, p));
    case 'polygon': {
      const pts = polyPoints(o);
      if (pts.length === 0) return Math.hypot(p.x, p.y);
      let d = Infinity;
      for (let i = 0; i < pts.length; i++) {
        d = Math.min(d, segmentDistance(p, pts[i]!, pts[(i + 1) % pts.length]!));
      }
      return d;
    }
    case 'cylinder': {
      const ry = Math.min(o.ry, o.height / 2);
      const capY = o.height / 2 - ry;
      // The union's signed distance: the least of its parts'.
      return Math.abs(
        Math.min(
          roundedSigned(o.width, o.height - 2 * ry, 0, p),
          ellipseSigned(o.width / 2, ry, -capY, p),
          ellipseSigned(o.width / 2, ry, capY, p)
        )
      );
    }
  }
}

/** Whether `(px, py)` lies strictly inside the simple polygon `pts` (even-odd ray cast). */
function pointInPolygon(px: number, py: number, pts: readonly Point[]): boolean {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const a = pts[i]!;
    const b = pts[j]!;
    if (a.y > py !== b.y > py && px < ((b.x - a.x) * (py - a.y)) / (b.y - a.y) + a.x) {
      inside = !inside;
    }
  }
  return inside;
}

/** Whether segment `a–b`'s bounding box is completely disjoint from `[x0, x1] × [y0, y1]`. */
function segmentMissesBox(
  a: Point,
  b: Point,
  x0: number,
  y0: number,
  x1: number,
  y1: number
): boolean {
  return (
    Math.max(a.x, b.x) < x0 ||
    Math.min(a.x, b.x) > x1 ||
    Math.max(a.y, b.y) < y0 ||
    Math.min(a.y, b.y) > y1
  );
}

const axisEnter = (a: number, d: number, lo: number, hi: number): number =>
  d > 0 ? (lo - a) / d : (hi - a) / d;

const axisExit = (a: number, d: number, lo: number, hi: number): number =>
  d > 0 ? (hi - a) / d : (lo - a) / d;

const axisOpen = (a: number, d: number, lo: number, hi: number): boolean =>
  d !== 0 || (a > lo && a < hi);

/**
 * Whether segment `a–b` misses (`0`), touches only the boundary of (`1`), or enters the open
 * interior of (`2`) the rectangle `[x0, x1] × [y0, y1]`.
 */
function segmentRectHit(
  a: Point,
  b: Point,
  x0: number,
  y0: number,
  x1: number,
  y1: number
): 0 | 1 | 2 {
  if (segmentMissesBox(a, b, x0, y0, x1, y1)) return 0;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const t0 = Math.max(
    0,
    dx !== 0 ? axisEnter(a.x, dx, x0, x1) : 0,
    dy !== 0 ? axisEnter(a.y, dy, y0, y1) : 0
  );
  const t1 = Math.min(
    1,
    dx !== 0 ? axisExit(a.x, dx, x0, x1) : 1,
    dy !== 0 ? axisExit(a.y, dy, y0, y1) : 1
  );
  if (t0 > t1) return 0;
  return t0 < t1 && axisOpen(a.x, dx, x0, x1) && axisOpen(a.y, dy, y0, y1) ? 2 : 1;
}

/** Smallest absolute coordinate in the closed interval `[lo, hi]`. */
function minAbs(lo: number, hi: number): number {
  if (lo > 0) return lo;
  return hi < 0 ? -hi : 0;
}

/** Whether `(a, b, c, d)` are a centered axis-aligned diamond with `a, c` on the y-axis. */
const isAxisDiamond = (a: Point, b: Point, c: Point, d: Point): boolean =>
  a.x === 0 && c.x === 0 && b.y === 0 && d.y === 0 && a.y === -c.y && b.x === -d.x;

const OUTLINE_EPS = 1e-6;

/** Fast path for a 4-vertex centered diamond; `undefined` when `pts` is not one. */
function diamondAgainst(
  pts: readonly Point[],
  x0: number,
  y0: number,
  x1: number,
  y1: number
): 'cross' | 'in' | 'out' | undefined {
  if (pts.length !== 4) return undefined;
  const p0 = pts[0]!;
  const p1 = pts[1]!;
  const p2 = pts[2]!;
  const p3 = pts[3]!;
  let hw = 0;
  let hh = 0;
  if (isAxisDiamond(p0, p1, p2, p3)) {
    hw = Math.abs(p1.x);
    hh = Math.abs(p0.y);
  } else if (isAxisDiamond(p1, p2, p3, p0)) {
    hw = Math.abs(p2.x);
    hh = Math.abs(p1.y);
  } else {
    return undefined;
  }
  if (!(hw > 0 && hh > 0)) return 'out';
  const lim = 1 - OUTLINE_EPS * Math.hypot(1 / hw, 1 / hh);
  const maxAx = Math.max(Math.abs(x0), Math.abs(x1));
  const maxAy = Math.max(Math.abs(y0), Math.abs(y1));
  if (maxAx / hw + maxAy / hh < lim) return 'in';
  return minAbs(x0, x1) / hw + minAbs(y0, y1) / hh >= lim ? 'out' : 'cross';
}

function polygonAgainst(
  pts: readonly Point[],
  x0: number,
  y0: number,
  x1: number,
  y1: number
): 'cross' | 'in' | 'out' {
  if (pts.length < 3) return 'out';
  const diamond = diamondAgainst(pts, x0, y0, x1, y1);
  if (diamond !== undefined) return diamond;
  const ix0 = x0 + OUTLINE_EPS;
  const iy0 = y0 + OUTLINE_EPS;
  const ix1 = x1 - OUTLINE_EPS;
  const iy1 = y1 - OUTLINE_EPS;
  const shrunk = ix0 < ix1 && iy0 < iy1;
  let hitsBoundary = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const a = pts[j]!;
    const b = pts[i]!;
    const hit = segmentRectHit(a, b, x0, y0, x1, y1);
    if (hit === 0) continue;
    hitsBoundary = true;
    if (hit === 2 && (!shrunk || segmentRectHit(a, b, ix0, iy0, ix1, iy1) === 2)) return 'cross';
  }
  if (!pointInPolygon((x0 + x1) / 2, (y0 + y1) / 2, pts)) return 'out';
  return hitsBoundary ? 'cross' : 'in';
}

function roundedRectAgainst(
  o: Extract<Outline, { kind: 'rect' }>,
  x0: number,
  y0: number,
  x1: number,
  y1: number
): 'cross' | 'in' | 'out' {
  const hw = o.width / 2;
  const hh = o.height / 2;
  const maxAx = Math.max(Math.abs(x0), Math.abs(x1));
  const maxAy = Math.max(Math.abs(y0), Math.abs(y1));
  const inHw = hw - OUTLINE_EPS;
  const inHh = hh - OUTLINE_EPS;
  if (minAbs(x0, x1) >= inHw || minAbs(y0, y1) >= inHh) return 'out';
  if (o.rx <= 0) return maxAx < inHw && maxAy < inHh ? 'in' : 'cross';
  const rad = Math.min(o.rx, hw, hh);
  if (rad <= OUTLINE_EPS) return maxAx < inHw && maxAy < inHh ? 'in' : 'cross';
  const cx = hw - rad;
  const cy = hh - rad;
  const r2 = (rad - OUTLINE_EPS) * (rad - OUTLINE_EPS);
  const maxQx = Math.max(0, maxAx - cx);
  const maxQy = Math.max(0, maxAy - cy);
  if (maxQx * maxQx + maxQy * maxQy < r2) return 'in';
  const minQx = Math.max(0, minAbs(x0, x1) - cx);
  const minQy = Math.max(0, minAbs(y0, y1) - cy);
  return minQx * minQx + minQy * minQy >= r2 ? 'out' : 'cross';
}

function ellipseAgainst(
  o: Extract<Outline, { kind: 'ellipse' }>,
  x0: number,
  y0: number,
  x1: number,
  y1: number
): 'cross' | 'in' | 'out' {
  const rx = o.rx - OUTLINE_EPS;
  const ry = o.ry - OUTLINE_EPS;
  if (rx <= 0 || ry <= 0) return 'out';
  const ux = Math.max(Math.abs(x0), Math.abs(x1)) / rx;
  const uy = Math.max(Math.abs(y0), Math.abs(y1)) / ry;
  if (ux * ux + uy * uy < 1) return 'in';
  const lx = minAbs(x0, x1) / rx;
  const ly = minAbs(y0, y1) / ry;
  return lx * lx + ly * ly >= 1 ? 'out' : 'cross';
}

function cylinderAgainst(
  o: Extract<Outline, { kind: 'cylinder' }>,
  x0: number,
  y0: number,
  x1: number,
  y1: number
): 'cross' | 'in' | 'out' {
  const hw = o.width / 2;
  const hh = o.height / 2;
  const inHw = hw - OUTLINE_EPS;
  if (inHw <= 0 || hh <= OUTLINE_EPS) return 'out';
  const maxAx = Math.max(Math.abs(x0), Math.abs(x1));
  const maxAy = Math.max(Math.abs(y0), Math.abs(y1));
  const ry = Math.min(o.ry, hh);
  const capY = hh - ry;
  const inRy = ry - OUTLINE_EPS;
  if (inRy <= 0) return maxAx < inHw && maxAy < hh - OUTLINE_EPS ? 'in' : 'cross';
  const ux = maxAx / inHw;
  const uy = Math.max(0, maxAy - capY) / inRy;
  if (ux * ux + uy * uy < 1) return 'in';
  const lx = minAbs(x0, x1) / inHw;
  const ly = Math.max(0, minAbs(y0, y1) - capY) / inRy;
  return lx * lx + ly * ly >= 1 ? 'out' : 'cross';
}

/**
 * Classifies an axis-aligned rectangle `[x0, x1] × [y0, y1]` (in `o`'s frame, known to overlap
 * `o`'s bounding box and not contain it) against `o`: `'in'` when every point lies strictly
 * inside `o`, `'out'` when no point lies strictly inside `o`, and `'cross'` otherwise.
 */
export function rectAgainstOutline(
  o: Outline,
  x0: number,
  y0: number,
  x1: number,
  y1: number
): 'cross' | 'in' | 'out' {
  switch (o.kind) {
    case 'rect':
      return roundedRectAgainst(o, x0, y0, x1, y1);
    case 'ellipse':
      return ellipseAgainst(o, x0, y0, x1, y1);
    case 'cylinder':
      return cylinderAgainst(o, x0, y0, x1, y1);
    case 'polygon':
      return polygonAgainst(polyPoints(o), x0, y0, x1, y1);
  }
}
