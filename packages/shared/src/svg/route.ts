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

const hypot0 = (dx: number, dy: number): number => {
  if (dx === 0) return Math.abs(dy) || 1;
  if (dy === 0) return Math.abs(dx) || 1;
  return Math.hypot(dx, dy) || 1;
};

function addTurn(
  p: RoutePoint[],
  x: number,
  y: number,
  px: number,
  py: number,
  pt: RoutePoint
): void {
  if (!near(x, y, px, py) && !near(x, y, pt.x, pt.y)) p.push({ x, y, axis: pt.axis });
}

function addStepTurn(
  out: RoutePoint[],
  kind: CurveKind,
  pt: RoutePoint,
  startTrim: number,
  endTrim: number
): void {
  const prev = out[out.length - 1];
  if (!prev) return;
  const px = prev.x;
  const py = prev.y;
  if (Math.abs(pt.x - px) < 0.01 || Math.abs(pt.y - py) < 0.01) return;
  if (pt.axis !== 'h') {
    const ty = stepCorner(kind, py, pt.y, startTrim, endTrim);
    addTurn(out, px, ty, px, py, pt);
    addTurn(out, pt.x, ty, px, py, pt);
    return;
  }
  const tx = stepCorner(kind, px, pt.x, startTrim, endTrim);
  addTurn(out, tx, py, px, py, pt);
  addTurn(out, tx, pt.y, px, py, pt);
}

function stepPoints(
  kind: CurveKind,
  route: RoutePoint[],
  startTrim: number,
  endTrim: number
): RoutePoint[] {
  const points = movedStep(kind, route, startTrim, endTrim);
  const out: RoutePoint[] = [];
  for (let i = 0; i < points.length; i++) {
    const pt = points[i]!;
    addStepTurn(out, kind, pt, i === 1 ? startTrim : 0, i === points.length - 1 ? endTrim : 0);
    out.push(pt);
  }
  return out;
}

const aligned = (p: readonly RoutePoint[], i: number): boolean =>
  Math.abs(p[i]!.x - p[i - 1]!.x) < 0.01 || Math.abs(p[i]!.y - p[i - 1]!.y) < 0.01;

const straight = (p: readonly RoutePoint[], kind: CurveKind, i: number): boolean =>
  kind === 'linear' || kind === 'rounded' || aligned(p, i);

function turnsAt(p: readonly RoutePoint[], linear: boolean, i: number): boolean {
  if (linear || i <= 0 || i >= p.length - 1) return false;
  const a = p[i - 1]!;
  const b = p[i]!;
  const c = p[i + 1]!;
  const dx1 = Math.abs(b.x - a.x);
  const dy1 = Math.abs(b.y - a.y);
  const dx2 = Math.abs(c.x - b.x);
  const dy2 = Math.abs(c.y - b.y);
  return (
    dx1 < 0.01 !== dx2 < 0.01 &&
    (dx1 < 0.01 || dy1 < 0.01) &&
    (dx2 < 0.01 || dy2 < 0.01) &&
    dx1 + dy1 >= 0.01 &&
    dx2 + dy2 >= 0.01
  );
}

function midRun(p: readonly RoutePoint[], i: number): boolean {
  if (i >= p.length - 1 || !aligned(p, i) || !aligned(p, i + 1)) return false;
  const a = p[i - 1]!;
  const b = p[i]!;
  const c = p[i + 1]!;
  return (b.x - a.x) * (c.x - b.x) + (b.y - a.y) * (c.y - b.y) > 0;
}

const along = (p: readonly RoutePoint[], i: number, ux: number, uy: number): number =>
  Math.abs(p[i]!.x - p[i - 1]!.x) * Math.abs(ux) + Math.abs(p[i]!.y - p[i - 1]!.y) * Math.abs(uy);

// Shared scratch for `unitDir` so it allocates no tuple on every call.
let unitX = 0;
let unitY = 0;

function unitDir(p: readonly RoutePoint[], kind: CurveKind, i: number, j: number): void {
  const a = p[i]!;
  const b = p[j]!;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const k = Math.max(i, j);
  if (!straight(p, kind, k)) {
    const horiz = p[k]?.axis === 'h';
    unitX = horiz ? Math.sign(dx) || 1 : 0;
    unitY = horiz ? 0 : Math.sign(dy) || 1;
    return;
  }
  const len = hypot0(dx, dy);
  unitX = dx / len;
  unitY = dy / len;
}

// A curve into a marker runs straight for a little way first, where there is room.
const lead = (run: number): number => Math.min(LEAD, run / 4);

/**
 * The path for a route of two or more points (every caller checks), trimmed at both ends to
 * leave room for markers. Between two points not in line the route is one S along the flow (or a
 * step in a stepped route); where the route turns a corner it is rounded, by `radius` (a
 * `LayoutModelEdge.radius`, D878) or else 5. `route` is only read.
 */
const isStraight2 = (p: readonly RoutePoint[], kind: CurveKind): boolean =>
  p.length === 2 && (kind === 'rounded' || kind === 'linear');

export function routePath(
  w: SvgWriter,
  route: readonly RoutePoint[],
  kind: CurveKind,
  startTrim: number,
  endTrim: number,
  radius?: number
): EdgePath {
  return drawRoute(
    w,
    isStraight2(route, kind) ? (route as RoutePoint[]) : [...route],
    kind,
    startTrim,
    endTrim,
    radius
  );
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
  const fast = isStraight2(route, kind);
  const p = !fast && isStepped(kind) ? stepPoints(kind, route, startTrim, endTrim) : route;
  let last = p.length - 1;
  unitDir(p, kind, 0, 1);
  const sdx = unitX;
  const sdy = unitY;
  const p0 = p[0]!;
  const pLast = p[last]!;
  const sx = p0.x;
  const sy = p0.y;
  const ex = pLast.x;
  const ey = pLast.y;
  if (fast) {
    const x0 = sx + sdx * startTrim;
    const y0 = sy + sdy * startTrim;
    const x1 = ex - sdx * endTrim;
    const y1 = ey - sdy * endTrim;
    const pb = w.path().moveTo(x0, y0);
    if (!near(x1, y1, x0, y0)) pb.lineTo(x1, y1);
    return { d: pb.done(), sx, sy, sdx: -sdx, sdy: -sdy, ex, ey, edx: sdx, edy: sdy };
  }
  const linear = kind === 'linear';
  unitDir(p, kind, last - 1, last);
  const edx = unitX;
  const edy = unitY;
  p[0] = { x: sx + sdx * startTrim, y: sy + sdy * startTrim, axis: p0.axis };
  p[last] = { x: ex - edx * endTrim, y: ey - edy * endTrim, axis: pLast.axis };
  const arrives =
    endTrim > 0 && (!straight(p, kind, last) || turnsAt(p, linear, last - 1))
      ? lead(along(p, last, edx, edy))
      : 0;
  const leaves =
    startTrim > 0 && (!straight(p, kind, 1) || turnsAt(p, linear, 1))
      ? lead(along(p, 1, sdx, sdy))
      : 0;
  if (arrives >= 1) {
    const end = p[last]!;
    p[last] = { x: end.x - edx * arrives, y: end.y - edy * arrives, axis: end.axis };
    p.push(end);
    last++;
  }
  if (leaves >= 1) {
    const start = p[0];
    p.splice(1, 0, { x: start.x + sdx * leaves, y: start.y + sdy * leaves, axis: p[1]!.axis });
  }
  return { d: draw(w, p, kind, radius), sx, sy, sdx: -sdx, sdy: -sdy, ex, ey, edx, edy };
}

// Current pen position during `draw()` (non-reentrant: only calls PathBuilder methods).
let curX = 0;
let curY = 0;

function drawLine(b: ReturnType<SvgWriter['path']>, x: number, y: number): void {
  if (near(x, y, curX, curY)) return;
  b.lineTo(x, y);
  curX = x;
  curY = y;
}

function drawSweep(b: ReturnType<SvgWriter['path']>, pt: RoutePoint): void {
  const x = pt.x;
  const y = pt.y;
  const down = pt.axis !== 'h';
  const run = down ? y - curY : x - curX;
  const k = Math.abs(run) * ease(down ? x - curX : y - curY, run);
  const ux = down ? 0 : Math.sign(run) * k;
  const uy = down ? Math.sign(run) * k : 0;
  b.curveTo(curX + ux, curY + uy, x - ux, y - uy, x, y);
  curX = x;
  curY = y;
}

function drawCorner(
  b: ReturnType<SvgWriter['path']>,
  p: readonly RoutePoint[],
  kind: CurveKind,
  radius: number,
  i: number,
  halves: number
): void {
  const a = p[i - 1]!;
  const pt = p[i]!;
  const c = p[i + 1]!;
  const x = pt.x;
  const y = pt.y;
  const dx1 = x - a.x;
  const dy1 = y - a.y;
  const dx2 = c.x - x;
  const dy2 = c.y - y;
  const rounded = kind === 'rounded';
  let before = (Math.abs(dx1) + Math.abs(dy1)) * (halves & 1 ? 0.5 : 1);
  let after = (Math.abs(dx2) + Math.abs(dy2)) * (halves & 2 ? 0.5 : 1);
  if (rounded) before = after = Math.min(radius, before, after);
  if ((!rounded && isStepped(kind)) || !before) {
    drawLine(b, x, y);
    return;
  }
  const len1 = hypot0(dx1, dy1);
  const ux = dx1 / len1;
  const uy = dy1 / len1;
  const len2 = hypot0(dx2, dy2);
  const vx = dx2 / len2;
  const vy = dy2 / len2;
  drawLine(b, x - ux * before, y - uy * before);
  curX = x + vx * after;
  curY = y + vy * after;
  if (rounded) {
    b.arcTo(before, before, 0, false, ux * vy - uy * vx > 0, curX, curY);
  } else {
    b.curveTo(
      x - ux * before * (1 - HANDLE),
      y - uy * before * (1 - HANDLE),
      x + vx * after * (1 - HANDLE),
      y + vy * after * (1 - HANDLE),
      curX,
      curY
    );
  }
}

/** The path data through a route's points: S-curves between offset points, corners rounded. */
function draw(w: SvgWriter, p: readonly RoutePoint[], kind: CurveKind, radius = RADIUS): PathData {
  const linear = kind === 'linear';
  const alwaysStraight = linear || kind === 'rounded';
  const p0 = p[0]!;
  const b = w.path().moveTo(p0.x, p0.y);
  curX = p0.x;
  curY = p0.y;
  let prev = false;
  let cur = turnsAt(p, linear, 1);
  for (let i = 1; i < p.length; i++) {
    const next = turnsAt(p, linear, i + 1);
    const pt = p[i]!;
    if (!alwaysStraight && !aligned(p, i)) drawSweep(b, pt);
    else if (cur) drawCorner(b, p, kind, radius, i, (prev ? 1 : 0) | (next ? 2 : 0));
    else if (!midRun(p, i)) drawLine(b, pt.x, pt.y);
    prev = cur;
    cur = next;
  }
  return b.done();
}
