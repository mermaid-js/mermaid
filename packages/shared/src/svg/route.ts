// Edge paths from layout routes, trimmed at each end for an end marker (DESIGN §7.1):
// `routePath`. The one route drawing every graph diagram shares.
import type { Warning } from '@mermaid-js/core';
import type { EdgeCurve, EdgeRouting, LayoutModelEdge, RoutePoint } from '@mermaid-js/core/layout';
import type { PathData, SvgWriter } from '@mermaid-js/core/svg';

// How far an edge runs straight before a marker at its end, where it has the room.
export const LEAD = 6;
// How far from the marker room at the end of a leg `stepBefore` and `stepAfter` put their step
// (less where the leg is short).
const STEP_INSET = 12;
// The radius of the arc at a corner of a rounded route (v12's `rounded` curve), less where a
// leg is too short for it.
const RADIUS = 5;
// How far the handles of a wide turn reach along its two legs.
const HANDLE = 0.62;

// The d3 curve names of v12's `flowchart.curve` enum with no step: drawn as S-curves.
const D3_CURVES: ReadonlySet<string> = new Set([
  'basis',
  'bumpX',
  'bumpY',
  'cardinal',
  'catmullRom',
  'monotoneX',
  'monotoneY',
  'natural',
]);

/** How the line between two route points is drawn, from the v12 `curve` name. */
export type CurveKind = EdgeCurve;

/** Whether a curve name is one of the three step curves, which turn at right angles. */
const isStepped = (kind: string): kind is 'step' | 'stepBefore' | 'stepAfter' =>
  kind === 'step' || kind === 'stepBefore' || kind === 'stepAfter';

/**
 * The curve an unknown name is drawn with: flowchart's default curve (in its code, pinned to it
 * by a spec in diagram-flowchart), which class and requirement also take when nothing is set.
 */
export const DEFAULT_CURVE = 'rounded' satisfies CurveKind;

/**
 * The curve kind for a v12 `curve` name. A d3 curve factory name (`basis`, `cardinal`, …) is drawn
 * `curved`, as is an unset name. Any other name is drawn with {@link DEFAULT_CURVE} and reported to
 * `warn` as `CURVE_UNKNOWN` (D602, D681). Use {@link curveReporter} to warn once per name.
 */
export function curveKind(curve: string | undefined, warn?: (warning: Warning) => void): CurveKind {
  if (curve === undefined || D3_CURVES.has(curve)) return 'curved';
  if (curve === 'linear' || curve === 'rounded') return curve;
  if (isStepped(curve)) return curve;
  warn?.({
    code: 'CURVE_UNKNOWN',
    message: `Unknown curve "${curve}": edges are drawn with the default curve (curve: ${DEFAULT_CURVE})`,
  });
  return DEFAULT_CURVE;
}

/** {@link curveKind} for one render: each unknown name is reported once, however many edges use it. */
export function curveReporter(
  warn: (warning: Warning) => void
): (curve: string | undefined) => CurveKind {
  const seen = new Set<string>();
  return (curve) =>
    curveKind(curve, (w) => {
      if (curve === undefined || seen.has(curve)) return;
      seen.add(curve);
      warn(w);
    });
}

/**
 * The curve resolver for one render (D733): called with a type's own curve names, strongest
 * first (a per-edge curve, then `<type>.curve`, …), it draws the first that is set, else
 * `global` (the top-level `curve` key), else `fallback`, the type's default. The config keys
 * have no schema defaults, so an unset key is `undefined`. A name goes through
 * {@link curveReporter}: an unknown one is drawn with {@link DEFAULT_CURVE} and warns
 * `CURVE_UNKNOWN` once per render (D602, D681).
 */
export function curveResolver(
  global: string | undefined,
  fallback: CurveKind,
  warn: (warning: Warning) => void
): (...own: readonly (string | undefined)[]) => CurveKind {
  const kindOf = curveReporter(warn);
  return (...own) => {
    const name = own.find((c) => c !== undefined) ?? global;
    return name === undefined ? fallback : kindOf(name);
  };
}

/** How the layout engine routes edges drawn with this curve: right angles but for two. */
export function curveRouting(kind: CurveKind): EdgeRouting {
  if (kind === 'linear') return 'straight';
  return kind === 'curved' ? 'curved' : 'stepped';
}

export interface EdgePath {
  d: PathData;
  /** Start tip and the way a start marker points. */
  sx: number;
  sy: number;
  sdx: number;
  sdy: number;
  /** End tip and the way an end marker points. */
  ex: number;
  ey: number;
  edx: number;
  edy: number;
}

// The S-curve handle factor of the layered engine's `ease`.
const ease = (across: number, along: number): number =>
  Math.max(0.25, Math.min(0.5, (4 * Math.abs(along)) / (Math.abs(across) || 1)));

// Where a step curve turns between two coordinates: near the start, near the end or halfway.
// `startTrim` and `endTrim` are the marker room at each end, which the step stays clear of.
function stepCorner(
  kind: CurveKind,
  from: number,
  to: number,
  startTrim: number,
  endTrim: number
): number {
  const sign = Math.sign(to - from);
  // The step stays clear of the marker room, and (on a short leg) within a quarter of what is left.
  const inset = Math.min(STEP_INSET, Math.max(0, Math.abs(to - from) - startTrim - endTrim) / 4);
  if (kind === 'stepBefore') return from + sign * (startTrim + inset);
  if (kind === 'stepAfter') return to - sign * (endTrim + inset);
  return (from + to) / 2;
}

/**
 * A route that goes along, across and along again, with the across leg moved to where
 * `stepBefore` or `stepAfter` turns. Any other route stays as the engine routed it.
 */
function movedStep(
  kind: CurveKind,
  route: readonly RoutePoint[],
  startTrim: number,
  endTrim: number
): readonly RoutePoint[] {
  if (kind === 'step' || route.length !== 4) return route;
  const [a, b, c, d] = route as [RoutePoint, RoutePoint, RoutePoint, RoutePoint];
  const eq = (u: number, v: number): boolean => Math.abs(u - v) < 0.01;
  // The across leg moves only where it already lies between the ends, clear of the marker room
  // at each: a U-shaped route would otherwise enter its last node from the wrong side.
  const between = (at: number, from: number, to: number): boolean => {
    const sign = Math.sign(to - from);
    return (
      sign !== 0 &&
      sign * (at - (from + sign * startTrim)) > 0 &&
      sign * (to - sign * endTrim - at) > 0
    );
  };
  if (eq(a.x, b.x) && eq(b.y, c.y) && eq(c.x, d.x)) {
    if (!between(b.y, a.y, d.y)) return route;
    const y = stepCorner(kind, a.y, d.y, startTrim, endTrim);
    return [a, { ...b, y }, { ...c, y }, d];
  }
  if (eq(a.y, b.y) && eq(b.x, c.x) && eq(c.y, d.y)) {
    if (!between(b.x, a.x, d.x)) return route;
    const x = stepCorner(kind, a.x, d.x, startTrim, endTrim);
    return [a, { ...b, x }, { ...c, x }, d];
  }
  return route;
}

const near = (ax: number, ay: number, bx: number, by: number): boolean =>
  Math.abs(ax - bx) < 0.01 && Math.abs(ay - by) < 0.01;

/**
 * A route's points (stepped routes with their turns added) and the tests on its legs. One array
 * of point records: a route that is not stepped is worked on in the array it is given, which the
 * caller hands over (`drawRoute`); a changed point is replaced by a new record, never edited, so
 * records shared with the layout stay as they were.
 */
class Legs {
  readonly p: RoutePoint[];
  last = 0;
  /** The unit vector {@link unit} found. */
  ux = 0;
  uy = 0;
  private readonly linear: boolean;

  constructor(
    readonly kind: CurveKind,
    route: RoutePoint[],
    startTrim: number,
    endTrim: number
  ) {
    this.linear = kind === 'linear';
    if (isStepped(kind)) {
      const points = movedStep(kind, route, startTrim, endTrim);
      this.p = [];
      for (const [i, p] of points.entries()) {
        // Only the first leg has marker room at its start, and the last at its end.
        this.step(p, i === 1 ? startTrim : 0, i === points.length - 1 ? endTrim : 0);
        this.p.push(p);
      }
    } else this.p = route;
    this.last = this.p.length - 1;
  }

  /** Adds the turn of a stepped route between the last point and p, where they are not in line. */
  private step(p: RoutePoint, startTrim: number, endTrim: number): void {
    const last = this.p.length - 1;
    if (last < 0) return;
    const px = this.x(last);
    const py = this.y(last);
    const offset = Math.abs(p.x - px) >= 0.01 && Math.abs(p.y - py) >= 0.01;
    if (!offset) return;
    // The turn: along then across, or across then along.
    if (p.axis !== 'h') {
      const ty = stepCorner(this.kind, py, p.y, startTrim, endTrim);
      this.turn(px, ty, px, py, p);
      this.turn(p.x, ty, px, py, p);
      return;
    }
    const tx = stepCorner(this.kind, px, p.x, startTrim, endTrim);
    this.turn(tx, py, px, py, p);
    this.turn(tx, p.y, px, py, p);
  }

  private turn(x: number, y: number, px: number, py: number, p: RoutePoint): void {
    if (near(x, y, px, py) || near(x, y, p.x, p.y)) return;
    this.p.push({ x, y, axis: p.axis });
  }

  x(i: number): number {
    return this.p[i]!.x;
  }

  y(i: number): number {
    return this.p[i]!.y;
  }

  /** 1 where point i's leg runs across (`axis: 'h'`), else 0 (also past the end). */
  axis(i: number): number {
    return this.p[i]?.axis === 'h' ? 1 : 0;
  }

  /** Replaces point i by a new record at (x, y) with the same axis. */
  move(i: number, x: number, y: number): void {
    this.p[i] = { x, y, axis: this.p[i]!.axis };
  }

  aligned(i: number): boolean {
    return Math.abs(this.x(i) - this.x(i - 1)) < 0.01 || Math.abs(this.y(i) - this.y(i - 1)) < 0.01;
  }

  straight(i: number): boolean {
    return this.linear || this.kind === 'rounded' || this.aligned(i);
  }

  /** Sets ({@link ux}, {@link uy}) to the way the line leaves point i towards point j. */
  unit(i: number, j: number, axis: number): void {
    if (!this.straight(Math.max(i, j))) {
      this.ux = axis === 0 ? 0 : Math.sign(this.x(j) - this.x(i)) || 1;
      this.uy = axis === 0 ? Math.sign(this.y(j) - this.y(i)) || 1 : 0;
      return;
    }
    const dx = this.x(j) - this.x(i);
    const dy = this.y(j) - this.y(i);
    const len = Math.hypot(dx, dy) || 1;
    this.ux = dx / len;
    this.uy = dy / len;
  }

  length(i: number): number {
    return Math.abs(this.x(i) - this.x(i - 1)) + Math.abs(this.y(i) - this.y(i - 1));
  }

  /** Whether the route turns a right angle at point i. */
  turns(i: number): boolean {
    return (
      !this.linear &&
      i > 0 &&
      i < this.last &&
      this.aligned(i) &&
      this.aligned(i + 1) &&
      this.length(i) >= 0.01 &&
      this.length(i + 1) >= 0.01 &&
      Math.abs(this.x(i) - this.x(i - 1)) < 0.01 !== Math.abs(this.x(i + 1) - this.x(i)) < 0.01
    );
  }

  /** Whether point i lies part of the way along one straight run, where it adds nothing. */
  midRun(i: number): boolean {
    if (i >= this.last || !this.aligned(i) || !this.aligned(i + 1)) return false;
    const x = this.x(i);
    const y = this.y(i);
    return (
      (x - this.x(i - 1)) * (this.x(i + 1) - x) + (y - this.y(i - 1)) * (this.y(i + 1) - y) > 0
    );
  }

  /** How far leg i runs along (ux, uy). */
  along(i: number, ux: number, uy: number): number {
    return (
      Math.abs(this.x(i) - this.x(i - 1)) * Math.abs(ux) +
      Math.abs(this.y(i) - this.y(i - 1)) * Math.abs(uy)
    );
  }

  /** Inserts a new record at (x, y) before point `at`, with the axis of the point there now. */
  insert(at: number, x: number, y: number): void {
    this.p.splice(at, 0, { x, y, axis: this.p[at]!.axis });
    this.last++;
  }
}

// A curve into a marker runs straight for a little way first, where there is room.
const lead = (run: number): number => Math.min(LEAD, run / 4);

/**
 * The path for a route of two or more points (every caller checks), trimmed at both ends to
 * leave room for markers. Between two points not in line the route is one S along the flow (or a
 * step in a stepped route); where the route turns a corner it is rounded, by `radius` (a
 * `LayoutModelEdge.radius`, D878) or else 5. `route` is only read.
 */
export function routePath(
  w: SvgWriter,
  route: readonly RoutePoint[],
  kind: CurveKind,
  startTrim: number,
  endTrim: number,
  radius?: number
): EdgePath {
  return drawRoute(w, [...route], kind, startTrim, endTrim, radius);
}

/**
 * Draws a laid-out edge's path with the engine's curve and corner radius (D878) over a
 * self-loop's rounded curve (D733) and `e.curve`. Pass `points` to hand over a caller-owned
 * copy that {@link drawRoute} works in place; otherwise `route.points` is read without editing it.
 */
export function drawEdgeRoute(
  w: SvgWriter,
  route: Pick<LayoutModelEdge, 'points' | 'curve' | 'radius'>,
  e: { readonly source: string; readonly target: string; readonly curve: CurveKind },
  startTrim: number,
  endTrim: number,
  points?: RoutePoint[]
): EdgePath {
  const kind = route.curve ?? (e.source === e.target ? 'rounded' : e.curve);
  return points
    ? drawRoute(w, points, kind, startTrim, endTrim, route.radius)
    : routePath(w, route.points, kind, startTrim, endTrim, route.radius);
}

/**
 * {@link routePath} for a caller that hands over its own copy of the route: the array is worked
 * on in place (records are replaced, never edited) and must not be used afterwards.
 */
export function drawRoute(
  w: SvgWriter,
  route: RoutePoint[],
  kind: CurveKind,
  startTrim: number,
  endTrim: number,
  radius?: number
): EdgePath {
  const r = new Legs(kind, route, startTrim, endTrim);
  let last = r.last;
  r.unit(0, 1, r.axis(1));
  const sdx = r.ux;
  const sdy = r.uy;
  r.unit(last - 1, last, r.axis(last));
  const edx = r.ux;
  const edy = r.uy;
  const sx = r.x(0);
  const sy = r.y(0);
  const ex = r.x(last);
  const ey = r.y(last);
  r.move(0, sx + sdx * startTrim, sy + sdy * startTrim);
  r.move(last, ex - edx * endTrim, ey - edy * endTrim);
  const arrives =
    endTrim > 0 && (!r.straight(last) || r.turns(last - 1)) ? lead(r.along(last, edx, edy)) : 0;
  const leaves = startTrim > 0 && (!r.straight(1) || r.turns(1)) ? lead(r.along(1, sdx, sdy)) : 0;
  if (arrives >= 1) {
    r.insert(last, r.x(last) - edx * arrives, r.y(last) - edy * arrives);
    last++;
  }
  if (leaves >= 1) {
    r.insert(1, r.x(0) + sdx * leaves, r.y(0) + sdy * leaves);
    last++;
  }
  return { d: draw(w, r, kind, radius), sx, sy, sdx: -sdx, sdy: -sdy, ex, ey, edx, edy };
}

/** The pen drawing a route: the path so far and where it has reached. */
class Pen {
  private readonly b: ReturnType<SvgWriter['path']>;
  private atX: number;
  private atY: number;
  private readonly stepped: boolean;

  constructor(
    w: SvgWriter,
    private readonly r: Legs,
    private readonly kind: CurveKind
  ) {
    this.stepped = isStepped(kind);
    this.atX = r.x(0);
    this.atY = r.y(0);
    this.b = w.path().moveTo(this.atX, this.atY);
  }

  lineTo(x: number, y: number): void {
    if (near(x, y, this.atX, this.atY)) return;
    this.b.lineTo(x, y);
    this.atX = x;
    this.atY = y;
  }

  /** One S along the flow to point i, which is not in line with the point before it. */
  sweep(i: number): void {
    const { atX, atY } = this;
    const x = this.r.x(i);
    const y = this.r.y(i);
    const down = this.r.axis(i) === 0;
    const run = down ? y - atY : x - atX;
    const k = Math.abs(run) * ease(down ? x - atX : y - atY, run);
    const ux = down ? 0 : Math.sign(run) * k;
    const uy = down ? Math.sign(run) * k : 0;
    this.b.curveTo(atX + ux, atY + uy, x - ux, y - uy, x, y);
    this.atX = x;
    this.atY = y;
  }

  /** The rounded right-angle turn at point i; `radius` as {@link routePath}'s. */
  corner(i: number, radius = RADIUS): void {
    const { r, kind } = this;
    const x = r.x(i);
    const y = r.y(i);
    let before = r.turns(i - 1) ? r.length(i) / 2 : r.length(i);
    let after = r.turns(i + 1) ? r.length(i + 1) / 2 : r.length(i + 1);
    if (kind === 'rounded') before = after = Math.min(radius, before, after);
    // A step curve turns at the point itself, as does a rounded corner of radius 0: a right angle.
    if (this.stepped || !before) {
      this.lineTo(x, y);
      return;
    }
    r.unit(i - 1, i, r.axis(i));
    const ux = r.ux;
    const uy = r.uy;
    r.unit(i, i + 1, r.axis(i + 1));
    const vx = r.ux;
    const vy = r.uy;
    this.lineTo(x - ux * before, y - uy * before);
    const atX = x + vx * after;
    const atY = y + vy * after;
    this.atX = atX;
    this.atY = atY;
    // A right-angle turn, so the arc's radius is its leg; the sweep follows the turn (y down).
    if (kind === 'rounded') {
      this.b.arcTo(before, before, 0, false, ux * vy - uy * vx > 0, atX, atY);
    } else {
      this.b.curveTo(
        x - ux * before * (1 - HANDLE),
        y - uy * before * (1 - HANDLE),
        x + vx * after * (1 - HANDLE),
        y + vy * after * (1 - HANDLE),
        atX,
        atY
      );
    }
  }

  done(): PathData {
    return this.b.done();
  }
}

/** The path data through a route's points: S-curves between offset points, corners rounded. */
function draw(w: SvgWriter, r: Legs, kind: CurveKind, radius?: number): PathData {
  const pen = new Pen(w, r, kind);
  for (let i = 1; i <= r.last; i++) {
    if (!r.straight(i)) pen.sweep(i);
    else if (r.turns(i)) pen.corner(i, radius);
    else if (!r.midRun(i)) pen.lineTo(r.x(i), r.y(i));
  }
  return pen.done();
}
