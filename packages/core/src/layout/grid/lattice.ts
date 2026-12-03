/**
 * The `grid` router's lattice (D877, mermaid-js/mermaid-v13#1651): the crossings of the open
 * stretches of the lattice lines (`lines.ts`), and the arcs between neighbouring crossings on
 * one line. It is sparse: a crossing is there only where a level stretch meets an upright one,
 * where a stretch ends at a box, and where it runs over a group's border. Its size follows what
 * routes can use, not the number of lines squared.
 *
 * A stretch is open where its track says so and no node or title is in the way. An arc knows
 * the innermost group it runs in or along: an edge may use an arc that is in no group, or in a
 * group around one of its ends. A level arc has the index of its left crossing, an upright arc
 * that of its upper crossing.
 *
 * v12's router (develop a9d92c6abe, `routerTopology.ts`, by timmy-wright) builds such a sparse
 * graph per container; this one covers the whole diagram, so a route crosses group borders
 * without being cut into parts.
 */
import type { Rect } from './edges.ts';
import { lineOf, merged, type Lines, type Track } from './lines.ts';
import type { Scene, SceneBox } from './scene.ts';

type Span = [number, number];

/** The lines of one direction and the crossings on each, in order along it. */
export interface LineIndex {
  at: Float64Array;
  on: Int32Array[];
}

export interface Lattice {
  /** How many crossings there are. */
  count: number;
  x: Float64Array;
  y: Float64Array;
  /** For crossing `v` and direction `d` (0 right, 1 down, 2 left, 3 up), `next[v * 4 + d]` is the next crossing, or -1. */
  next: Int32Array;
  /** For each level arc, 1 + the index of the innermost group it is in, or 0. */
  boxH: Int32Array;
  /** The same for each upright arc. */
  boxV: Int32Array;
  /** For each level arc, 1 + the index of an edge whose label it runs through, or 0. */
  labelH: Int32Array;
  labelV: Int32Array;
  /** How many routes run along each level arc. */
  usedH: Uint16Array;
  usedV: Uint16Array;
  /** How many routes run level through each crossing, or turn or end there. */
  levelAt: Uint16Array;
  /** How many routes run upright through each crossing, or turn or end there. */
  uprightAt: Uint16Array;
  /** The level lines by y, their crossings by x. */
  rows: LineIndex;
  /** The upright lines by x, their crossings by y. */
  columns: LineIndex;
}

/** The first index in sorted `a` whose value is at least `v`. */
export function lowerBound(a: ArrayLike<number>, v: number): number {
  let lo = 0;
  let hi = a.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (a[mid]! < v) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/** One direction of the scene: `lo`/`hi` run along the lines, `from`/`to` across them. */
interface Wall {
  lo: number;
  hi: number;
  from: number;
  to: number;
  /** 1 + the box's index. */
  owner: number;
}

const wall = (b: SceneBox, i: number, upright: boolean): Wall =>
  upright
    ? { lo: b.y0, hi: b.y1, from: b.x0, to: b.x1, owner: i + 1 }
    : { lo: b.x0, hi: b.x1, from: b.y0, to: b.y1, owner: i + 1 };

/** `spans` in order, with those that touch or overlap joined and those of no length left out. */
const joined = (spans: Span[]): Span[] => merged(spans).filter(([lo, hi]) => hi > lo);

/** What is left of the span from `lo` to `hi` outside `solids`, which are in order. */
function outside(lo: number, hi: number, solids: readonly Wall[], out: Span[]): void {
  let from = lo;
  for (const s of solids) {
    if (s.hi <= from || s.hi <= s.lo) continue;
    if (s.lo >= hi) break;
    if (s.lo > from) out.push([from, s.lo]);
    from = s.hi;
  }
  if (hi > from) out.push([from, hi]);
}

/** A track's two rays: from each end of its stretch to the first of `solids`, or to `extent`. */
function rays(t: Track, solids: readonly Wall[], extent: Span, out: Span[]): void {
  let up = extent[1];
  let down = extent[0];
  for (const s of solids) {
    if (s.hi <= s.lo) continue;
    if (s.hi > t.hi) up = Math.min(up, Math.max(t.hi, s.lo));
    if (s.lo < t.lo) down = Math.max(down, Math.min(t.lo, s.hi));
  }
  out.push([t.hi, up], [down, t.lo]);
}

/** One line: where it is, where it is open, and the groups it runs in or along, outermost first. */
interface Line {
  at: number;
  spans: Span[];
  groups: Wall[];
}

/** The open lines of one direction, in order. */
function openLines(scene: Scene, lines: Lines, upright: boolean, extent: Span): Line[] {
  const at = upright ? lines.xs : lines.ys;
  const tracks: Track[][] = Array.from(at, () => []);
  for (const t of lines.tracks) {
    const k = t.upright === upright ? lineOf(at, t.at) : -1;
    if (k >= 0) tracks[k]!.push(t);
  }
  const walls = scene.boxes.map((b, i) => wall(b, i, upright));
  const solids = walls.filter((_, i) => scene.boxes[i]!.kind !== 'group');
  const groups = walls.filter((_, i) => scene.boxes[i]!.kind === 'group');
  solids.sort((a, b) => a.lo - b.lo);
  return tracks.map((list, k) => {
    const v = at[k]!;
    const on = (w: Wall): boolean => w.from <= v && v <= w.to;
    const blocked = solids.filter(on);
    const spans: Span[] = [];
    for (const t of list) {
      if (t.solid) outside(Math.max(t.lo, extent[0]), Math.min(t.hi, extent[1]), blocked, spans);
      if (t.rays) rays(t, blocked, extent, spans);
    }
    return { at: v, spans: joined(spans), groups: groups.filter(on) };
  });
}

/** The index of the span of `spans` that holds `v`, or -1. */
function spanAt(spans: readonly Span[], v: number): number {
  let lo = 0;
  let hi = spans.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const s = spans[mid]!;
    if (v < s[0]) hi = mid - 1;
    else if (v > s[1]) lo = mid + 1;
    else return mid;
  }
  return -1;
}

/** The crossings while the lattice is built. */
interface Crossings {
  x: number[];
  y: number[];
  ids: Map<number, Map<number, number>>;
  /** The crossings on each row and on each column, in no order, perhaps repeated. */
  rows: number[][];
  columns: number[][];
}

/** The crossing at `(x, y)`, made if it is not there. */
function crossing(c: Crossings, x: number, y: number): number {
  let row = c.ids.get(y);
  if (!row) c.ids.set(y, (row = new Map<number, number>()));
  let id = row.get(x);
  if (id === undefined) {
    id = c.x.length;
    row.set(x, id);
    c.x.push(x);
    c.y.push(y);
  }
  return id;
}

/** The crossings a line has by itself: the ends of its spans, and where it runs over a group's border. */
function ownCrossings(c: Crossings, line: Line, upright: boolean, list: number[]): void {
  const add = (v: number): number =>
    list.push(upright ? crossing(c, line.at, v) : crossing(c, v, line.at));
  for (const [lo, hi] of line.spans) {
    add(lo);
    add(hi);
    for (const g of line.groups) {
      if (g.lo > lo && g.lo < hi) add(g.lo);
      if (g.hi > lo && g.hi < hi) add(g.hi);
    }
  }
}

/** The crossings of every column with every row, as long as there are no more than `most`. */
function meet(c: Crossings, rows: readonly Line[], columns: readonly Line[], most: number): void {
  const ys = rows.map((r) => r.at);
  columns.forEach((column, i) => {
    for (const [lo, hi] of c.x.length > most ? [] : column.spans) {
      for (let j = lowerBound(ys, lo); j < rows.length && ys[j]! <= hi; j++) {
        if (spanAt(rows[j]!.spans, column.at) < 0) continue;
        const id = crossing(c, column.at, ys[j]!);
        c.rows[j]!.push(id);
        c.columns[i]!.push(id);
      }
    }
  });
}

/** 1 + the index of the innermost group of `line` around the point `v` on it, or 0. */
function ownerAt(line: Line, v: number): number {
  let owner = 0;
  for (const g of line.groups) if (g.lo <= v && v <= g.hi) owner = g.owner;
  return owner;
}

/**
 * Joins the crossings of each line of one direction into arcs, and returns the index of the
 * lines: `forward` is the direction of a line's next crossing (0 for rows, 1 for columns).
 */
function link(
  l: Lattice,
  lines: readonly Line[],
  lists: readonly number[][],
  forward: number
): LineIndex {
  const along = forward === 0 ? l.x : l.y;
  const box = forward === 0 ? l.boxH : l.boxV;
  const on = lists.map((list, k) => {
    const line = lines[k]!;
    const ids = Int32Array.from(new Set(list)).sort((a, b) => along[a]! - along[b]!);
    for (let i = 0; i + 1 < ids.length; i++) {
      const [a, b] = [ids[i]!, ids[i + 1]!];
      const s = spanAt(line.spans, along[a]!);
      // An arc joins two crossings of one span.
      if (s < 0 || line.spans[s]![1] < along[b]!) continue;
      l.next[a * 4 + forward] = b;
      l.next[b * 4 + forward + 2] = a;
      box[a] = ownerAt(line, (along[a]! + along[b]!) / 2);
    }
    return ids;
  });
  return { at: Float64Array.from(lines, (line) => line.at), on };
}

/** The stretch of each axis that holds every box and every line. */
function extents(scene: Scene, lines: Lines): [x: Span, y: Span] {
  const x: Span = [lines.xs[0] ?? 0, lines.xs[lines.xs.length - 1] ?? 0];
  const y: Span = [lines.ys[0] ?? 0, lines.ys[lines.ys.length - 1] ?? 0];
  for (const b of scene.boxes) {
    x[0] = Math.min(x[0], b.x0);
    x[1] = Math.max(x[1], b.x1);
    y[0] = Math.min(y[0], b.y0);
    y[1] = Math.max(y[1], b.y1);
  }
  return [x, y];
}

/**
 * The lattice of `scene` on `lines`, or nothing when it would have more than `most` crossings.
 */
export function buildLattice(scene: Scene, lines: Lines, most: number): Lattice | undefined {
  const [ex, ey] = extents(scene, lines);
  const columns = openLines(scene, lines, true, ey);
  const rows = openLines(scene, lines, false, ex);
  const c: Crossings = {
    x: [],
    y: [],
    ids: new Map(),
    rows: rows.map(() => []),
    columns: columns.map(() => []),
  };
  rows.forEach((line, k) => ownCrossings(c, line, false, c.rows[k]!));
  columns.forEach((line, k) => ownCrossings(c, line, true, c.columns[k]!));
  meet(c, rows, columns, most);
  const count = c.x.length;
  if (count > most) return undefined;
  const l: Lattice = {
    count,
    x: Float64Array.from(c.x),
    y: Float64Array.from(c.y),
    next: new Int32Array(count * 4).fill(-1),
    boxH: new Int32Array(count),
    boxV: new Int32Array(count),
    labelH: new Int32Array(count),
    labelV: new Int32Array(count),
    usedH: new Uint16Array(count),
    usedV: new Uint16Array(count),
    levelAt: new Uint16Array(count),
    uprightAt: new Uint16Array(count),
    rows: { at: new Float64Array(0), on: [] },
    columns: { at: new Float64Array(0), on: [] },
  };
  l.rows = link(l, rows, c.rows, 0);
  l.columns = link(l, columns, c.columns, 1);
  return l;
}

/** Whether the arc between the neighbouring crossings `a` and `b` is level. */
export const isLevel = (l: Lattice, a: number, b: number): boolean => l.y[a] === l.y[b];

/** The index of the arc between the neighbouring crossings `a` and `b`: its left or upper end. */
export const arcOf = (l: Lattice, a: number, b: number): number =>
  l.x[a]! < l.x[b]! || l.y[a]! < l.y[b]! ? a : b;

/** Writes `value` as the label of the arcs of one direction that run through `r`. */
function paintLines(
  l: Lattice,
  index: LineIndex,
  forward: number,
  across: Span,
  alongSpan: Span,
  value: number
): void {
  const along = forward === 0 ? l.x : l.y;
  const label = forward === 0 ? l.labelH : l.labelV;
  for (let k = lowerBound(index.at, across[0]); k < index.at.length; k++) {
    if (index.at[k]! > across[1]) break;
    for (const v of index.on[k]!) {
      const to = l.next[v * 4 + forward]!;
      if (to >= 0 && along[v]! < alongSpan[1] && along[to]! > alongSpan[0]) label[v] = value;
    }
  }
}

/** Writes `value` as the label of the arcs that run through `r` or along its sides. */
export function paintLabel(l: Lattice, r: Rect, value: number): void {
  paintLines(l, l.rows, 0, [r.y0, r.y1], [r.x0, r.x1], value);
  paintLines(l, l.columns, 1, [r.x0, r.x1], [r.y0, r.y1], value);
}

/** The crossing of line `k` of `index` at `v` along it, or -1. */
export function crossingOn(
  l: Lattice,
  index: LineIndex,
  forward: number,
  k: number,
  v: number
): number {
  const along = forward === 0 ? l.x : l.y;
  const ids = index.on[k]!;
  let lo = 0;
  let hi = ids.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (along[ids[mid]!]! < v) lo = mid + 1;
    else hi = mid;
  }
  return lo < ids.length && along[ids[lo]!] === v ? ids[lo]! : -1;
}

/** Adds `by` (1 or -1) to the use counts of the route through the crossings `path`. */
export function mark(l: Lattice, path: readonly number[], by: number): void {
  for (let k = 0; k + 1 < path.length; k++) {
    const [a, b] = [path[k]!, path[k + 1]!];
    const level = isLevel(l, a, b);
    const used = level ? l.usedH : l.usedV;
    const at = level ? l.levelAt : l.uprightAt;
    used[arcOf(l, a, b)]! += by;
    at[a]! += by;
    at[b]! += by;
  }
}
