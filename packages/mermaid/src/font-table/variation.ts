// cspell:words avar fvar glyf gvar HVAR sfnt wght HarfBuzz
/**
 * Advance widths of a variable font at an instance (D895): the axes from `fvar`, normalised
 * through `avar`, and the advance deltas from `HVAR`, or from the phantom points in `gvar` when
 * the font has no `HVAR` (OpenType "Font variations overview").
 */
import { pointCounts } from './glyf.ts';
import { FontError, Reader, type Sfnt } from './sfnt.ts';

export interface Axis {
  readonly tag: string;
  readonly min: number;
  readonly default: number;
  readonly max: number;
}

/** A glyph's advance delta in font units at the instance it was made for. */
export type AdvanceDelta = (glyph: number) => number;

const f2dot14 = (view: DataView, at: number): number => view.getInt16(at) / 16384;
const fixed = (view: DataView, at: number): number => view.getInt32(at) / 65536;
const toF2Dot14 = (v: number): number => Math.round(v * 16384) / 16384;

/** The axes of `fvar`, or none for a static font. */
export function readAxes(font: Sfnt): Axis[] {
  const fvar = font.tables.get('fvar');
  if (!fvar) return [];
  const at = fvar.getUint16(4);
  const size = fvar.getUint16(10);
  return Array.from({ length: fvar.getUint16(8) }, (_, i) => {
    const a = at + i * size;
    const tag = String.fromCharCode(...[0, 1, 2, 3].map((k) => fvar.getUint8(a + k)));
    return { tag, min: fixed(fvar, a + 4), default: fixed(fvar, a + 8), max: fixed(fvar, a + 12) };
  });
}

/** Whether `avar` is version 2, whose axis-mapping variations this reader does not apply. */
export const avar2 = (font: Sfnt): boolean => font.tables.get('avar')?.getUint16(0) === 2;

/** `avar`'s segment map for each axis, as [from, to] pairs. */
function segmentMaps(font: Sfnt): [number, number][][] {
  const avar = font.tables.get('avar');
  if (!avar) return [];
  const maps: [number, number][][] = [];
  let at = 8;
  for (let i = avar.getUint16(6); i > 0; i--) {
    const count = avar.getUint16(at);
    const pairs: [number, number][] = [];
    for (let k = 0; k < count; k++)
      pairs.push([f2dot14(avar, at + 2 + k * 4), f2dot14(avar, at + 4 + k * 4)]);
    maps.push(pairs);
    at += 2 + count * 4;
  }
  return maps;
}

/** `v` through a piecewise linear segment map. */
function mapped(v: number, pairs: readonly [number, number][]): number {
  if (pairs.length === 0) return v;
  for (let k = 1; k < pairs.length; k++) {
    const [x0, y0] = pairs[k - 1] as [number, number];
    const [x1, y1] = pairs[k] as [number, number];
    if (v <= x1) return v <= x0 ? y0 : y0 + ((v - x0) * (y1 - y0)) / (x1 - x0);
  }
  return (pairs.at(-1) as [number, number])[1];
}

/** Normalised coordinates of `location` (axis tag → user value; other axes at their default). */
export function normalize(
  font: Sfnt,
  axes: readonly Axis[],
  location: Readonly<Record<string, number>>
): number[] {
  const maps = segmentMaps(font);
  return axes.map((axis, i) => {
    const v = Math.min(axis.max, Math.max(axis.min, location[axis.tag] ?? axis.default));
    let n = 0;
    if (v < axis.default) n = (v - axis.default) / (axis.default - axis.min);
    else if (v > axis.default) n = (v - axis.default) / (axis.max - axis.default);
    return toF2Dot14(mapped(toF2Dot14(n), maps[i] ?? []));
  });
}

/**
 * The scalar of a region (start, peak and end per axis) at `coords`. An axis whose peak is 0, or
 * whose region is not well formed, does not limit the region.
 */
function scalar(
  starts: readonly number[],
  peaks: readonly number[],
  ends: readonly number[],
  coords: readonly number[]
): number {
  let s = 1;
  for (let i = 0; i < peaks.length; i++) {
    const [start, peak, end, v] = [starts[i] ?? 0, peaks[i] ?? 0, ends[i] ?? 0, coords[i] ?? 0];
    if (peak === 0 || start > peak || peak > end || (start < 0 && end > 0) || v === peak) continue;
    if (v <= start || v >= end) return 0;
    s *= v < peak ? (v - start) / (peak - start) : (end - v) / (end - peak);
  }
  return s;
}

/** The outer and inner delta-set index of `glyph` in `HVAR`'s advance map. */
function deltaSetIndex(hvar: DataView, glyph: number): [outer: number, inner: number] {
  const mapAt = hvar.getUint32(8);
  if (mapAt === 0) return [0, glyph];
  const format = hvar.getUint8(mapAt);
  const entryFormat = hvar.getUint8(mapAt + 1);
  const count = format === 0 ? hvar.getUint16(mapAt + 2) : hvar.getUint32(mapAt + 2);
  // An empty map maps each glyph to itself, as HarfBuzz reads it.
  if (count === 0) return [0, glyph];
  const size = ((entryFormat >> 4) & 3) + 1;
  const innerBits = (entryFormat & 0xf) + 1;
  let at = mapAt + (format === 0 ? 4 : 6) + Math.min(glyph, count - 1) * size;
  let entry = 0;
  for (let k = 0; k < size; k++) entry = entry * 256 + hvar.getUint8(at++);
  return [Math.floor(entry / 2 ** innerBits), entry % 2 ** innerBits];
}

/** The scalar of each region of the item variation store at `store`. */
function regionScalars(view: DataView, store: number, coords: readonly number[]): number[] {
  const list = store + view.getUint32(store + 2);
  const axisCount = view.getUint16(list);
  return Array.from({ length: view.getUint16(list + 2) }, (_, r) => {
    const at = list + 4 + r * axisCount * 6;
    const axis = (k: number): number[] =>
      Array.from({ length: axisCount }, (__, i) => f2dot14(view, at + i * 6 + k * 2));
    return scalar(axis(0), axis(1), axis(2), coords);
  });
}

/** The delta of item `inner` of item variation data `outer` of the store at `store`. */
function itemDelta(
  view: DataView,
  store: number,
  [outer, inner]: [number, number],
  scalars: readonly number[]
): number {
  if (outer >= view.getUint16(store + 6)) return 0;
  const data = store + view.getUint32(store + 8 + outer * 4);
  if (inner >= view.getUint16(data)) return 0;
  const wordField = view.getUint16(data + 2);
  const long = (wordField & 0x8000) !== 0;
  const words = wordField & 0x7fff;
  const regions = view.getUint16(data + 4);
  const big = long ? 4 : 2;
  const small = long ? 2 : 1;
  const r = new Reader(
    view,
    data + 6 + regions * 2 + inner * (words * big + (regions - words) * small)
  );
  let delta = 0;
  for (let i = 0; i < regions; i++)
    delta += r.int(i < words ? big : small) * (scalars[view.getUint16(data + 6 + i * 2)] ?? 0);
  return delta;
}

function hvarDelta(hvar: DataView, coords: readonly number[]): AdvanceDelta {
  const store = hvar.getUint32(4);
  const scalars = regionScalars(hvar, store, coords);
  return (glyph) => itemDelta(hvar, store, deltaSetIndex(hvar, glyph), scalars);
}

/** Packed point numbers (gvar "Packed point numbers"), or undefined for all points. */
function packedPoints(r: Reader): number[] | undefined {
  let count = r.u8();
  if (count === 0) return undefined;
  if (count & 0x80) count = ((count & 0x7f) << 8) | r.u8();
  const points: number[] = [];
  let point = 0;
  while (points.length < count) {
    const control = r.u8();
    for (let k = (control & 0x7f) + 1; k > 0; k--) {
      point += control & 0x80 ? r.u16() : r.u8();
      points.push(point);
    }
  }
  return points;
}

/** `count` packed deltas (gvar "Packed deltas"). */
function packedDeltas(r: Reader, count: number): number[] {
  const deltas: number[] = [];
  while (deltas.length < count) {
    const control = r.u8();
    const kind = control & 0xc0;
    for (let k = (control & 0x3f) + 1; k > 0; k--) {
      if (kind === 0x80) deltas.push(0);
      else deltas.push(r.int([1, 2, 1, 4][kind >> 6] as 1 | 2 | 4));
    }
  }
  return deltas;
}

interface Gvar {
  view: DataView;
  axisCount: number;
  shared: number;
  dataAt: number;
  longOffsets: boolean;
}

/** The peak, start and end of the tuple variation header at `r`, which it skips. */
function tupleRegion(g: Gvar, r: Reader, index: number): number[][] {
  const axes = (at: number): number[] =>
    Array.from({ length: g.axisCount }, (_, i) => f2dot14(g.view, at + i * 2));
  const peak = index & 0x8000 ? axes(r.at) : axes(g.shared + (index & 0xfff) * g.axisCount * 2);
  if (index & 0x8000) r.at += g.axisCount * 2;
  if (!(index & 0x4000))
    return [peak.map((p) => Math.min(0, p)), peak, peak.map((p) => Math.max(0, p))];
  const region = [axes(r.at), peak, axes(r.at + g.axisCount * 2)];
  r.at += g.axisCount * 4;
  return region;
}

/** The advance delta of one glyph: phantom point 2's x delta less phantom point 1's. */
function phantomDelta(g: Gvar, glyph: number, points: number, coords: readonly number[]): number {
  const offset = (i: number): number =>
    g.longOffsets ? g.view.getUint32(20 + i * 4) : g.view.getUint16(20 + i * 2) * 2;
  const start = g.dataAt + offset(glyph);
  const stop = g.dataAt + offset(glyph + 1);
  if (stop === start) return 0;
  const malformed = (): never => {
    throw new FontError(`the gvar data of glyph ${glyph} is malformed`);
  };
  const head = new Reader(g.view, start);
  const countField = head.u16();
  const data = new Reader(g.view, start + head.u16());
  const sharedPoints = countField & 0x8000 ? packedPoints(data) : undefined;
  let delta = 0;
  for (let t = countField & 0xfff; t > 0; t--) {
    const size = head.u16();
    const index = head.u16();
    const [starts, peaks, ends] = tupleRegion(g, head, index) as [number[], number[], number[]];
    const end = data.at + size;
    if (end > stop) malformed();
    const s = scalar(starts, peaks, ends, coords);
    const listed = index & 0x2000 ? packedPoints(data) : sharedPoints;
    if (s !== 0) {
      const numbers = listed ?? Array.from({ length: points + 4 }, (_, i) => i);
      const xs = packedDeltas(data, numbers.length);
      // The tuple's data must hold its deltas.
      if (data.at > end) malformed();
      // A point listed twice takes the sum of its deltas.
      const dx = (p: number): number =>
        numbers.reduce((sum, n, i) => (n === p ? sum + (xs[i] ?? 0) : sum), 0);
      delta += s * (dx(points + 1) - dx(points));
    }
    data.at = end;
  }
  return delta;
}

function gvarDelta(font: Sfnt, gvar: DataView, coords: readonly number[]): AdvanceDelta {
  const counts = pointCounts(font);
  if (!counts) throw new FontError('the variable font has neither HVAR nor TrueType outlines');
  const g: Gvar = {
    view: gvar,
    axisCount: gvar.getUint16(4),
    shared: gvar.getUint32(8),
    dataAt: gvar.getUint32(16),
    longOffsets: (gvar.getUint16(14) & 1) === 1,
  };
  const glyphs = gvar.getUint16(12);
  // Many code points share a glyph (a fallback glyph, say): each glyph's delta is read once.
  const known = new Map<number, number>();
  return (glyph) => {
    if (glyph >= glyphs) return 0;
    let delta = known.get(glyph);
    if (delta === undefined) {
      delta = phantomDelta(g, glyph, counts[glyph] ?? 0, coords);
      known.set(glyph, delta);
    }
    return delta;
  };
}

/** Advance deltas at normalised `coords`: from HVAR, else from gvar's phantom points. */
export function advanceDelta(font: Sfnt, coords: readonly number[]): AdvanceDelta {
  if (coords.every((c) => c === 0)) return () => 0;
  const hvar = font.tables.get('HVAR');
  if (hvar) return hvarDelta(hvar, coords);
  const gvar = font.tables.get('gvar');
  if (gvar) return gvarDelta(font, gvar, coords);
  throw new FontError('the variable font has neither HVAR nor gvar');
}
