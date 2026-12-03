/**
 * The `grid` router's lattice (D877, mermaid-js/mermaid-v13#1651): the crossings of the lattice
 * lines (`lines.ts`) and the arcs between neighbouring crossings, with what each arc runs
 * through. A crossing is `j * nx + i` for line `xs[i]` and line `ys[j]`. A level arc has the
 * index of its left crossing, an upright arc that of its upper crossing.
 *
 * A box is painted onto the arcs that run inside it or along its sides, the outermost groups
 * first, so an arc knows the innermost box it is in. An edge may use an arc that is in no box,
 * or in a group around one of its ends. An arc that no track opens (`lines.ts`) is shut to every
 * edge. Painting is v13's own; v12's router (develop a9d92c6abe, `routerTopology.ts`, by
 * timmy-wright) keeps an interval index per container instead.
 */
import type { Rect } from './edges.ts';
import { NEAR, type Lines, type Track } from './lines.ts';
import type { Scene } from './scene.ts';

/** What `boxH` and `boxV` hold for an arc that no track opens. */
export const SHUT = -1;

export interface Lattice {
  xs: Float64Array;
  ys: Float64Array;
  nx: number;
  ny: number;
  /** For each level arc, 1 + the index of the innermost box it is in, 0, or `SHUT`. */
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
}

/** The first index in sorted `a` whose value is at least `v`. */
export function lowerBound(a: Float64Array, v: number): number {
  let lo = 0;
  let hi = a.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (a[mid]! < v) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/** The first index in sorted `a` whose value is more than `v`. */
function upperBound(a: Float64Array, v: number): number {
  let lo = 0;
  let hi = a.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (a[mid]! <= v) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/**
 * Writes `value` to the arcs of `l` that run through `r` or along its sides: `level` and
 * `upright` are two arrays of `l`, one per arc direction. Returns how many arcs it wrote.
 */
export function paint(
  l: Lattice,
  level: Int32Array,
  upright: Int32Array,
  r: Rect,
  value: number
): number {
  const { xs, ys, nx, ny } = l;
  let count = 0;
  // Level arcs on the lines from y0 to y1, where they run between x0 and x1.
  const j0 = lowerBound(ys, r.y0);
  const j1 = upperBound(ys, r.y1) - 1;
  const i0 = Math.max(0, upperBound(xs, r.x0) - 1);
  const i1 = Math.min(nx - 2, lowerBound(xs, r.x1) - 1);
  for (let j = j0; j <= j1; j++) {
    for (let i = i0; i <= i1; i++) level[j * nx + i] = value;
    count += Math.max(0, i1 - i0 + 1);
  }
  // Upright arcs on the lines from x0 to x1, where they run between y0 and y1.
  const a0 = lowerBound(xs, r.x0);
  const a1 = upperBound(xs, r.x1) - 1;
  const b0 = Math.max(0, upperBound(ys, r.y0) - 1);
  const b1 = Math.min(ny - 2, lowerBound(ys, r.y1) - 1);
  for (let i = a0; i <= a1; i++) {
    for (let j = b0; j <= b1; j++) upright[j * nx + i] = value;
    count += Math.max(0, b1 - b0 + 1);
  }
  return count;
}

/** The index of the line of sorted `a` that stands for `v`: the nearest, a dropped line's neighbour. */
function lineOf(a: Float64Array, v: number): number {
  const i = lowerBound(a, v);
  if (i < a.length && a[i] === v) return i;
  const before = i > 0 && v - a[i - 1]! < NEAR ? i - 1 : -1;
  const after = i < a.length && a[i]! - v < NEAR ? i : -1;
  if (before >= 0 && after >= 0) return v - a[before]! <= a[after]! - v ? before : after;
  return Math.max(before, after);
}

/**
 * Opens the arcs of track `t` in `open` (one flag per arc, level arcs then upright ones). A ray
 * stops at the first arc that runs through a node or a title: `solid(box)` says so.
 */
function openTrack(l: Lattice, t: Track, open: Uint8Array, solid: (box: number) => boolean): void {
  const { nx, ny } = l;
  const [lines, along] = t.upright ? [l.xs, l.ys] : [l.ys, l.xs];
  const line = lineOf(lines, t.at);
  if (line < 0) return;
  const count = along.length - 1;
  // Arc `k` of the line runs from `along[k]` to `along[k + 1]`.
  const arc = (k: number): number => (t.upright ? k * nx + line : line * nx + k);
  const box = t.upright ? l.boxV : l.boxH;
  const base = t.upright ? nx * ny : 0;
  const first = lowerBound(along, t.lo);
  const last = upperBound(along, t.hi) - 1;
  if (t.solid) for (let k = first; k < last; k++) open[base + arc(k)] = 1;
  if (!t.rays) return;
  for (let k = Math.min(last, count); k < count && !solid(box[arc(k)]!); k++)
    open[base + arc(k)] = 1;
  for (let k = Math.min(first, count) - 1; k >= 0 && !solid(box[arc(k)]!); k--)
    open[base + arc(k)] = 1;
}

/** The lattice of `scene` on `lines`: every box painted, and every arc shut that no track opens. */
export function buildLattice(scene: Scene, lines: Lines): Lattice {
  const { xs, ys } = lines;
  const size = xs.length * ys.length;
  const l: Lattice = {
    xs,
    ys,
    nx: xs.length,
    ny: ys.length,
    boxH: new Int32Array(size),
    boxV: new Int32Array(size),
    labelH: new Int32Array(size),
    labelV: new Int32Array(size),
    usedH: new Uint16Array(size),
    usedV: new Uint16Array(size),
    levelAt: new Uint16Array(size),
    uprightAt: new Uint16Array(size),
  };
  scene.boxes.forEach((b, i) => paint(l, l.boxH, l.boxV, b, i + 1));
  const open = new Uint8Array(2 * size);
  const solid = (box: number): boolean => box > 0 && scene.boxes[box - 1]!.kind !== 'group';
  for (const t of lines.tracks) openTrack(l, t, open, solid);
  for (let k = 0; k < size; k++) {
    if (open[k] === 0) l.boxH[k] = SHUT;
    if (open[size + k] === 0) l.boxV[k] = SHUT;
  }
  return l;
}

/** Adds `by` (1 or -1) to the use counts of the route through the crossings `path`. */
export function mark(l: Lattice, path: readonly number[], by: number): void {
  for (let k = 0; k + 1 < path.length; k++) {
    const [a, b] = [path[k]!, path[k + 1]!];
    const level = Math.abs(a - b) === 1;
    const used = level ? l.usedH : l.usedV;
    const at = level ? l.levelAt : l.uprightAt;
    used[Math.min(a, b)]! += by;
    at[a]! += by;
    at[b]! += by;
  }
}
