/**
 * The lines the `grid` router's routes run on (D877, mermaid-js/mermaid-v13#1651). A route is
 * made of runs along these lines and turns where two of them cross, so the lines decide where
 * routes can go. Each line is a `Track`, which is open to routes only where it is of use:
 *
 * - through each box an edge ends at: its centre line, and slots beside it for further edges.
 *   Such a line is open from the box outwards as far as it runs clear of every node and title,
 *   which is as far as a straight run from one of its ports can go;
 * - lanes in the gaps between the boxes of one container, and around its content: in the middle
 *   of each gap and `LANE` px to either side, so that edges that must share a gap do not have
 *   to share a line. A lane is open along its container;
 * - lanes between boxes that share a row or a column of their container, as the items stacked in
 *   one cell do, open along that row or column and outwards from it like a box's lines;
 * - a lane on each side of a group's title, through the group and outwards from it.
 *
 * A port is where such a line meets a side of a box. Routes do not run along the sides.
 *
 * v12's router (develop a9d92c6abe, `layout-algorithms/grid/routerTopology.ts`, by timmy-wright)
 * builds a sparse visibility graph per container; the lines that are open here are the ones such
 * a graph has, and the lane distance and the corner clearance are v12's.
 */
import type { Rect } from './edges.ts';
import type { Scene } from './scene.ts';

/** How far a port keeps from the corners of its box (v12's `ROUTE_CLEARANCE_PX`). */
export const CORNER = 6;
/** Between two lanes of one gap. */
const LANE = 12;
/** The least distance between a lane and the boxes beside its gap. */
const LANE_ROOM = 8;
/** Lanes around a container's content. */
const OUTER = 2;
/** Between two slots of one side (v12's `LANE_SEPARATION_PX`). */
export const SLOT = 8;
/** Between the ports of unrelated edges on one side (v12's `EDGE_CLEARANCE_PX`). */
export const APART = 24;
/** Lines closer than this to a line that must be there are left out. */
export const NEAR = 2;

type Axis = 'x' | 'y';
type Span = readonly [number, number];

/** A line and where routes may run on it. */
export interface Track {
  /** The line is `x = at`; else `y = at`. */
  upright: boolean;
  at: number;
  /** A stretch of the line: a box's extent, a container's or a row's. */
  lo: number;
  hi: number;
  /** Routes may run along the stretch itself. */
  solid: boolean;
  /** Routes may run on from both ends of the stretch, up to the first node or title. */
  rays: boolean;
}

const span = (r: Rect, axis: Axis): Span => (axis === 'x' ? [r.x0, r.x1] : [r.y0, r.y1]);

const ALL: Span = [-Infinity, Infinity];

/** `spans` in order, with those that touch or overlap joined. */
export function merged(spans: readonly (readonly [number, number])[]): [number, number][] {
  const out: [number, number][] = [];
  for (const [lo, hi] of [...spans].sort((a, b) => a[0] - b[0] || a[1] - b[1])) {
    const last = out[out.length - 1];
    if (last && lo <= last[1]) last[1] = Math.max(last[1], hi);
    else out.push([lo, hi]);
  }
  return out;
}

/**
 * The lanes of the gap from `lo` to `hi`: its middle, and one to either side where it is wide
 * and the lines are not `coarse`.
 */
function lanes(lo: number, hi: number, coarse: boolean): number[] {
  const half = (hi - lo) / 2;
  if (half <= 0) return [];
  return !coarse && half - LANE >= LANE_ROOM
    ? [lo + half - LANE, lo + half, lo + half + LANE]
    : [lo + half];
}

/**
 * Lanes along `axis` for the boxes of one container, open along `along` (the container's extent
 * the other way): in each gap between the boxes, and `OUTER` lanes on each side of them all
 * (one when `coarse`), inside `limit` (the container's extent on `axis`) where there is one.
 */
function gapLanes(
  rects: readonly Rect[],
  axis: Axis,
  [limit, along]: readonly [Span | undefined, Span],
  coarse: boolean,
  out: Track[]
): void {
  const m = merged(rects.map((r) => span(r, axis)));
  if (m.length === 0) return;
  const at: number[] = [];
  for (let i = 1; i < m.length; i++) at.push(...lanes(m[i - 1]![1], m[i]![0], coarse));
  for (let k = 1; k <= (coarse ? 1 : OUTER); k++) {
    const lo = m[0]![0] - k * LANE;
    const hi = m[m.length - 1]![1] + k * LANE;
    if (!limit || lo >= limit[0] + CORNER) at.push(lo);
    if (!limit || hi <= limit[1] - CORNER) at.push(hi);
  }
  for (const v of at)
    out.push({
      upright: axis === 'x',
      at: v,
      lo: along[0],
      hi: along[1],
      solid: true,
      rays: false,
    });
}

/**
 * Lanes along `axis` in the gaps between boxes that share a band on the other axis: between the
 * items stacked in one cell, and through a cell that is empty, where the container's own gaps
 * (`gapLanes`) have none.
 */
function bandLanes(rects: readonly Rect[], axis: Axis, coarse: boolean, out: Track[]): void {
  const other: Axis = axis === 'x' ? 'y' : 'x';
  const sorted = [...rects].sort((a, b) => span(a, other)[0] - span(b, other)[0]);
  let band: Rect[] = [];
  let start = 0;
  let end = -Infinity;
  const flush = (): void => {
    const m = merged(band.map((r) => span(r, axis)));
    for (let i = 1; i < m.length; i++) {
      for (const at of lanes(m[i - 1]![1], m[i]![0], coarse))
        out.push({ upright: axis === 'x', at, lo: start, hi: end, solid: true, rays: true });
    }
  };
  for (const r of sorted) {
    const [lo, hi] = span(r, other);
    if (lo > end) {
      flush();
      band = [];
      start = lo;
    }
    band.push(r);
    end = Math.max(end, hi);
  }
  flush();
}

/** What the edges that end at a box ask of its lines. */
export interface Demand {
  /** How many edge ends the box has. */
  degree: number;
  /** Offsets from the centre lines that a bundle of parallel edges runs at. */
  offsets: Set<number>;
  /** Further lines through the box: where it faces the box at an edge's other end. */
  xs: number[];
  ys: number[];
}

/**
 * Where the lines through a box with `demand` cross its side from `lo` to `hi`, besides `more`.
 * `coarse` lines leave the slots for further edges out.
 */
function slots([lo, hi]: Span, demand: Demand, more: readonly number[], coarse: boolean): number[] {
  const mid = (lo + hi) / 2;
  const room = (hi - lo) / 2 - CORNER;
  const out = [mid, ...more];
  // A second edge on the side keeps `APART` from the first where the side has the room, and a
  // slot where it does not; a box with many edges gets a further pair of slots.
  if (!coarse && demand.degree > 1 && room >= SLOT) {
    const o = room >= APART ? APART : SLOT;
    out.push(mid - o, mid + o);
    if (demand.degree > 3 && room >= 2 * o) out.push(mid - 2 * o, mid + 2 * o);
  }
  for (const o of demand.offsets) if (Math.abs(o) <= room) out.push(mid + o);
  return out;
}

/** `must` and `may` in order, without repeats; a `may` line next to another line is dropped. */
function ordered(must: number[], may: number[]): Float64Array {
  const all: [number, boolean][] = [
    ...must.map((v): [number, boolean] => [v, true]),
    ...may.map((v): [number, boolean] => [v, false]),
  ];
  all.sort((a, b) => a[0] - b[0] || Number(b[1]) - Number(a[1]));
  const out: number[] = [];
  const kept: boolean[] = [];
  for (const [v, needed] of all) {
    const last = out.length - 1;
    if (needed) {
      if (last >= 0 && out[last] === v) continue;
      if (last >= 0 && !kept[last] && v - out[last]! < NEAR) {
        out.pop();
        kept.pop();
      }
    } else if (last >= 0 && v - out[last]! < NEAR) continue;
    out.push(v);
    kept.push(needed);
  }
  return Float64Array.from(out);
}

/** The index of the line of sorted `a` that stands for `v`: the nearest, a dropped line's neighbour. */
export function lineOf(a: Float64Array, v: number): number {
  let i = 0;
  for (let hi = a.length; i < hi; ) {
    const mid = (i + hi) >> 1;
    if (a[mid]! < v) i = mid + 1;
    else hi = mid;
  }
  if (i < a.length && a[i] === v) return i;
  const before = i > 0 && v - a[i - 1]! < NEAR ? i - 1 : -1;
  const after = i < a.length && a[i]! - v < NEAR ? i : -1;
  if (before >= 0 && after >= 0) return v - a[before]! <= a[after]! - v ? before : after;
  return Math.max(before, after);
}

export interface Lines {
  /** The upright lines, in order. */
  xs: Float64Array;
  /** The level lines, in order. */
  ys: Float64Array;
  tracks: Track[];
}

/** The tracks through the boxes that edges end at (`demands`, by box index). */
function boxTracks(scene: Scene, demands: ReadonlyMap<number, Demand>, coarse: boolean): Track[] {
  const out: Track[] = [];
  for (const [i, demand] of demands) {
    const b = scene.boxes[i]!;
    // An edge between a group and a box in it runs inside the group.
    const solid = b.kind === 'group';
    for (const at of slots([b.x0, b.x1], demand, demand.xs, coarse))
      out.push({ upright: true, at, lo: b.y0, hi: b.y1, solid, rays: true });
    for (const at of slots([b.y0, b.y1], demand, demand.ys, coarse))
      out.push({ upright: false, at, lo: b.x0, hi: b.x1, solid, rays: true });
  }
  return out;
}

/**
 * A lane on each side of every group's title, through the group and on from it, so that a route
 * into the group on its title's side has a line that is clear of the title.
 */
function titleLanes(scene: Scene, out: Track[]): void {
  for (const [group, title] of scene.titles) {
    const g = scene.boxes[group]!;
    const t = scene.boxes[title]!;
    for (const at of [t.x0 - NEAR, t.x1 + NEAR]) {
      if (at < g.x0 + CORNER || at > g.x1 - CORNER) continue;
      out.push({ upright: true, at, lo: g.y0, hi: g.y1, solid: true, rays: true });
    }
  }
}

/** The lanes of every container of `scene`. */
function laneTracks(scene: Scene, coarse: boolean): Track[] {
  const out: Track[] = [];
  titleLanes(scene, out);
  for (const [container, items] of scene.children) {
    const rects = items.map((i) => scene.boxes[i]!);
    const own = container < 0 ? undefined : scene.boxes[container]!;
    for (const axis of ['x', 'y'] as const) {
      const along = own ? span(own, axis === 'x' ? 'y' : 'x') : ALL;
      gapLanes(rects, axis, [own && span(own, axis), along], coarse, out);
      bandLanes(rects, axis, coarse, out);
    }
  }
  return out;
}

/**
 * The lattice lines of `scene` and where they are open; `demands` is by box index. `coarse`
 * lines are fewer, for a diagram whose lattice would be large: one lane in each gap, and through each box only its
 * centre lines and the lines its edges ask for.
 */
export function latticeLines(
  scene: Scene,
  demands: ReadonlyMap<number, Demand>,
  coarse: boolean
): Lines {
  const must = { x: [] as number[], y: [] as number[] };
  const may = { x: [] as number[], y: [] as number[] };
  const fixed = boxTracks(scene, demands, coarse);
  const free = laneTracks(scene, coarse);
  for (const t of fixed) must[t.upright ? 'x' : 'y'].push(t.at);
  for (const t of free) may[t.upright ? 'x' : 'y'].push(t.at);
  return { xs: ordered(must.x, may.x), ys: ordered(must.y, may.y), tracks: [...fixed, ...free] };
}
