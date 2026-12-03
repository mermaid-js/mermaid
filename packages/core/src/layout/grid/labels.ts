/**
 * Where the `grid` engine puts edge labels before its router places them around routes (D871,
 * ticket G2; G3 is mermaid-js/mermaid-v13#1651). A middle label sits half way along its route
 * (beside a self-loop) and keeps clear of every node; an end label (D102) sits beside the run
 * that leaves its end, and keeps clear of every node and every label placed before it. Where its
 * first place is taken, a label tries the middle, quarters and eighths of each run of its route,
 * on it and to either side, and else moves across past what is in the way, so it always ends clear.
 */
import type { LayoutGraph, LayoutModel, Point, RoutePoint, Side, Size } from '../types.ts';
import type { Rect } from './edges.ts';

/** Between a label and the line or box beside it. */
const CLEAR = 4;
/** v12's px defaults for end labels (`endLabelAlong`, `endLabelAcross`). */
const ALONG = 4;
const ACROSS = 6;

const rectAt = (p: Point, s: Size): Rect => ({
  x0: p.x - s.width / 2,
  y0: p.y - s.height / 2,
  x1: p.x + s.width / 2,
  y1: p.y + s.height / 2,
});

// Strict, so a label of no width inside a box still overlaps it.
const overlaps = (a: Rect, b: Rect): boolean =>
  !(a.x1 <= b.x0 || b.x1 <= a.x0 || a.y1 <= b.y0 || b.y1 <= a.y0);

/** The first wall a label of `size` at `p` would cover. */
const hit = (walls: readonly Rect[], p: Point, size: Size): Rect | undefined => {
  const r = rectAt(p, size);
  return walls.find((w) => overlaps(w, r));
};

const upright = (a: Point, b: Point): boolean => Math.abs(a.x - b.x) < 0.01;

/** The point a fraction `t` along the run from `a` to `b`. */
const along = (a: Point, b: Point, t: number): Point => ({
  x: a.x + (b.x - a.x) * t,
  y: a.y + (b.y - a.y) * t,
});

const length = (a: Point, b: Point): number => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);

/** The places on the run from `a` to `b` and beside it, middle first, then quarters and eighths. */
function spotsOn(a: Point, b: Point, size: Size): Point[] {
  const up = upright(a, b);
  const off = (up ? size.width : size.height) / 2 + CLEAR;
  return [1 / 2, 1 / 4, 3 / 4, 1 / 8, 7 / 8].flatMap((t) => {
    const c = along(a, b, t);
    return [0, 1, -1].map((side) =>
      up ? { x: c.x + side * off, y: c.y } : { x: c.x, y: c.y + side * off }
    );
  });
}

/** The first clear place on a run of `points` or beside it, longest run first. */
function onRuns(points: readonly Point[], size: Size, walls: readonly Rect[]): Point | undefined {
  const runs = points.slice(1).map((_, k) => k);
  runs.sort(
    (a, b) => length(points[b]!, points[b + 1]!) - length(points[a]!, points[a + 1]!) || a - b
  );
  for (const k of runs) {
    const spot = spotsOn(points[k]!, points[k + 1]!, size).find((p) => !hit(walls, p, size));
    if (spot) return spot;
  }
  return undefined;
}

/**
 * A clear place for a label of `size` that would sit at `at`: there, else on or beside a run of
 * the route, else `at` moved across (sideways when `up`) past each wall in its way.
 */
function clearOf(
  points: readonly Point[],
  at: Point,
  up: boolean,
  size: Size,
  walls: readonly Rect[]
): Point {
  const first = hit(walls, at, size);
  if (!first) return at;
  const spot = onRuns(points, size, walls);
  if (spot) return spot;
  const p = { ...at };
  const forward = up ? p.x >= (first.x0 + first.x1) / 2 : p.y >= (first.y0 + first.y1) / 2;
  for (let w: Rect | undefined = first; w; w = hit(walls, p, size)) {
    if (up) p.x = forward ? w.x1 + size.width / 2 + CLEAR : w.x0 - size.width / 2 - CLEAR;
    else p.y = forward ? w.y1 + size.height / 2 + CLEAR : w.y0 - size.height / 2 - CLEAR;
  }
  return p;
}

/** The point half way along `points`, and whether the run it is on is upright. */
function halfway(points: readonly Point[]): [Point, boolean] {
  let left = points.slice(1).reduce((sum, p, k) => sum + length(points[k]!, p), 0) / 2;
  for (let k = 0; k + 1 < points.length; k++) {
    const [a, b] = [points[k]!, points[k + 1]!];
    const run = length(a, b);
    if (left <= run || k + 2 === points.length) {
      return [along(a, b, run > 0 ? Math.min(1, left / run) : 0), upright(a, b)];
    }
    left -= run;
  }
  return [points[0]!, true];
}

const OUT: Readonly<Record<Side, Point>> = {
  top: { x: 0, y: -1 },
  bottom: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
};

/**
 * Where an end label goes before it is cleared: beside the run that leaves the end `p` through
 * `side`, `out` from the box, `ACROSS` off the line on the side the route does not turn to.
 */
function besideEnd(points: readonly RoutePoint[], side: Side, size: Size, out: number): Point {
  const p = points[0]!;
  const d = OUT[side];
  const deep = d.x !== 0 ? size.width : size.height;
  const wide = d.x !== 0 ? size.height : size.width;
  const turn = points.find((q) => (d.x !== 0 ? q.y !== p.y : q.x !== p.x));
  const lean = turn ? Math.sign(d.x !== 0 ? turn.y - p.y : turn.x - p.x) : 1;
  const across = -lean * (ACROSS + wide / 2);
  const reach = out + deep / 2;
  return d.x !== 0
    ? { x: p.x + d.x * reach, y: p.y + across }
    : { x: p.x + across, y: p.y + d.y * reach };
}

/** Places every edge's labels on `model`, whose routes are final. */
export function placeLabels(
  graph: LayoutGraph,
  model: LayoutModel,
  loops: ReadonlySet<string>
): void {
  const walls: Rect[] = [...model.nodes.values()].map((n) => rectAt(n, n));
  const nodes = walls.length;
  for (const e of graph.edges) {
    const placed = model.edges.get(e.id)!;
    if (!e.label) continue;
    const p = placed.points;
    const [at, up] = loops.has(e.id)
      ? [{ x: p[1]!.x + CLEAR + e.label.width / 2, y: (p[1]!.y + p[2]!.y) / 2 }, true]
      : halfway(p);
    placed.label = clearOf(p, at, up, e.label, walls.slice(0, nodes));
    walls.push(rectAt(placed.label, e.label));
  }
  const out = graph.metrics?.endLabelAlong ?? ALONG;
  const head = graph.headRoom ?? 0;
  for (const e of graph.edges) {
    const placed = model.edges.get(e.id)!;
    for (const [key, size, points, side, room] of [
      ['startLabel', e.startLabel, placed.points, placed.ports.source, out],
      ['endLabel', e.endLabel, [...placed.points].reverse(), placed.ports.target, out + head],
    ] as const) {
      if (!size) continue;
      const at = besideEnd(points, side, size, room);
      const spot = clearOf(points, at, upright(points[0]!, points[1]!), size, walls);
      placed[key] = spot;
      walls.push(rectAt(spot, size));
    }
  }
}
