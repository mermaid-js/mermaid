/**
 * Where an edge label's tag goes (#1362). The tag is centred on the centres' midpoint, where
 * v12 put the label (D441). Where the tag there would sit on a block's border, or wholly inside
 * a block it does not belong to, it slides along its edge to the nearest spot where it is clear
 * of both and leaves both arrowheads in view. Where no such spot exists, it stays at the
 * midpoint, as before.
 */
import { clipOutline, rectAgainstOutline, type Outline, type Point } from '../shapes/outline.ts';
import {
  markerReach,
  markerTrim,
  type Arrowheads,
  type MarkerReach,
} from '@mermaid-js/shared/svg/arrowheads';
import { BLOCK_METRICS, TAG_SPATIAL } from './metrics.ts';
import type { BlockEdgeLayout, BlockNodeLayout, Rect } from './types.ts';

type Where = 'cross' | 'in' | 'out';

/** Where `[rx0, rx1] × [ry0, ry1]` is against `b`'s outline, from the outline's own geometry. */
function exactAgainst(
  b: BlockNodeLayout,
  outline: Outline,
  rx0: number,
  ry0: number,
  rx1: number,
  ry1: number
): Where {
  const { box } = b;
  const bx0 = box.x;
  const by0 = box.y;
  const bx1 = bx0 + box.width;
  const by1 = by0 + box.height;
  if (!(rx0 < bx1 && bx0 < rx1 && ry0 < by1 && by0 < ry1)) return 'out';
  if (bx0 >= rx0 && by0 >= ry0 && bx1 <= rx1 && by1 <= ry1) return 'cross';
  return rectAgainstOutline(
    outline,
    rx0 - b.centre.x,
    ry0 - b.centre.y,
    rx1 - b.centre.x,
    ry1 - b.centre.y
  );
}

/**
 * Whether `(px, py)` is inside `outline` about `centre`: every block shape is star-shaped about
 * its centre, so the centre itself is inside.
 */
function inside(outline: Outline, centre: Point, px: number, py: number): boolean {
  const dx = px - centre.x;
  const dy = py - centre.y;
  if (dx === 0 && dy === 0) return true;
  const exit = clipOutline(outline, dx, dy);
  return Math.hypot(dx, dy) < Math.hypot(exit.x, exit.y);
}

/**
 * Where the rectangle is against `b`'s outline by the points around its rim, at most
 * `labelRimStep` apart: `cross` when some are inside and some outside, or the whole block is
 * under it. This is how every tag was placed before the outlines were tested exactly. It is
 * kept, with its arithmetic as it was, for a tag whose side lies on a border: there the answer
 * is a matter of rounding, and a tag must not move because the rounding changed.
 */
function sampledAgainst(
  b: BlockNodeLayout,
  outline: Outline,
  x: number,
  y: number,
  width: number,
  height: number
): Where {
  const { box, centre } = b;
  if (!(x < box.x + box.width && box.x < x + width && y < box.y + box.height && box.y < y + height))
    return 'out';
  if (
    box.x >= x &&
    box.y >= y &&
    box.x + box.width <= x + width &&
    box.y + box.height <= y + height
  )
    return 'cross';
  const step = BLOCK_METRICS.labelRimStep;
  const nx = Math.max(1, Math.ceil(width / step));
  const ny = Math.max(1, Math.ceil(height / step));
  const first = inside(outline, centre, x, y);
  for (let i = 0; i <= nx; i++) {
    const px = x + (width * i) / nx;
    if (inside(outline, centre, px, y) !== first) return 'cross';
    if (inside(outline, centre, px, y + height) !== first) return 'cross';
  }
  for (let j = 1; j < ny; j++) {
    const py = y + (height * j) / ny;
    if (inside(outline, centre, x, py) !== first) return 'cross';
    if (inside(outline, centre, x + width, py) !== first) return 'cross';
  }
  return first ? 'in' : 'out';
}

/**
 * Where the rectangle at `(x, y)` is against `b`'s outline: `cross` when part is inside and part
 * outside, or the whole block is under it; `in` when all of it is inside; `out` otherwise.
 *
 * The rectangle a little larger settles `out` and `in`, and a little smaller settles `cross`.
 * Where the two disagree a side lies on a border, and {@link sampledAgainst} decides.
 */
function againstScalar(
  b: BlockNodeLayout,
  x: number,
  y: number,
  width: number,
  height: number
): Where {
  const { outline, box } = b;
  if (!outline) return 'out';
  const x1 = x + width;
  const y1 = y + height;
  const d = BLOCK_METRICS.labelTangent;
  // Nearly every block tried is nowhere near the tag: the larger rectangle misses its box.
  if (
    !(x - d < box.x + box.width && box.x < x1 + d && y - d < box.y + box.height && box.y < y1 + d)
  )
    return 'out';
  const wide = exactAgainst(b, outline, x - d, y - d, x1 + d, y1 + d);
  if (wide !== 'cross') return wide;
  const narrow = exactAgainst(b, outline, x + d, y + d, x1 - d, y1 - d);
  return narrow === 'cross' ? 'cross' : sampledAgainst(b, outline, x, y, width, height);
}

/**
 * The blocks a tag is placed among, and the ones it may sit inside: its edge's ends and the
 * composites that hold both.
 */
export interface TagField {
  readonly blocks: readonly BlockNodeLayout[];
  readonly homes: ReadonlySet<BlockNodeLayout>;
}

/**
 * Whether the rectangle at `(x, y)` crosses no block border and is inside no block but its homes.
 */
function clearScalar(
  x: number,
  y: number,
  width: number,
  height: number,
  field: TagField
): boolean {
  const { blocks, homes } = field;
  for (const b of blocks) {
    const where = againstScalar(b, x, y, width, height);
    if (where === 'cross' || (where === 'in' && !homes.has(b))) return false;
  }
  return true;
}

/**
 * The edge `s → t` a tag slides on, how much of each end its arrowhead takes along the line, and
 * the box each arrowhead is drawn in.
 */
export interface TagTrack {
  readonly s: Point;
  readonly t: Point;
  readonly headStart: number;
  readonly headEnd: number;
  readonly reachStart: MarkerReach;
  readonly reachEnd: MarkerReach;
}

/** Precomputed arrowhead collision box for a fixed line direction and grown tag half-size. */
interface HeadBox {
  readonly cx: number;
  readonly cy: number;
  readonly limX: number;
  readonly limY: number;
  readonly limU: number;
  readonly limV: number;
}

function makeHeadBox(
  end: Point,
  dirX: number,
  dirY: number,
  hw: number,
  hh: number,
  reach: MarkerReach
): HeadBox | undefined {
  if (!(reach.back > 0)) return undefined;
  const ax = Math.abs(dirX);
  const ay = Math.abs(dirY);
  const along = reach.back / 2;
  return {
    cx: end.x + dirX * along,
    cy: end.y + dirY * along,
    limX: hw + ax * along + ay * reach.side,
    limY: hh + ay * along + ax * reach.side,
    limU: along + hw * ax + hh * ay,
    limV: reach.side + hw * ay + hh * ax,
  };
}

/** Whether a grown tag centred at `(cx, cy)` overlaps the precomputed arrowhead box `h`. */
function hitsHead(cx: number, cy: number, ux: number, uy: number, h: HeadBox): boolean {
  const dx = cx - h.cx;
  const dy = cy - h.cy;
  return (
    Math.abs(dx) < h.limX &&
    Math.abs(dy) < h.limY &&
    Math.abs(dx * ux + dy * uy) < h.limU &&
    Math.abs(dy * ux - dx * uy) < h.limV
  );
}

interface ScanRange {
  readonly lo: number;
  readonly hi: number;
  readonly home: number;
  readonly maxIdx: number;
  readonly left: number;
  readonly right: number;
}

interface ScanCursor {
  readonly lo: number;
  readonly hi: number;
  readonly home: number;
  readonly step: number;
  readonly maxIdx: number;
  readonly dHi: number;
  hiPending: boolean;
  lIdx: number;
  rIdx: number;
  spot: number;
  dist: number;
}

/** Advances `c` to the next nearest candidate (ties: `hi`, then lower spot). */
function advanceCursor(c: ScanCursor, stride: number): boolean {
  if (!c.hiPending && c.lIdx < 0 && c.rIdx > c.maxIdx) return false;
  const dL = c.lIdx >= 0 ? Math.abs(c.lo + c.lIdx * c.step - c.home) : Infinity;
  const dR = c.rIdx <= c.maxIdx ? Math.abs(c.lo + c.rIdx * c.step - c.home) : Infinity;
  const useLeft = dL <= dR;
  const dGrid = useLeft ? dL : dR;
  if (c.hiPending && c.dHi <= dGrid) {
    c.spot = c.hi;
    c.dist = c.dHi;
    c.hiPending = false;
  } else if (useLeft) {
    c.spot = c.lo + c.lIdx * c.step;
    c.dist = dL;
    c.lIdx -= stride;
  } else {
    c.spot = c.lo + c.rIdx * c.step;
    c.dist = dR;
    c.rIdx += stride;
  }
  return true;
}

/** Largest grid index `<= left` whose distance from `home` exceeds `loDist`. */
function refineLeftStart(range: ScanRange, step: number, loDist: number): number {
  const { lo, home, left } = range;
  let idx =
    loDist < 0 ? left : Math.max(-1, Math.min(left, Math.floor((home - lo - loDist) / step)));
  while (idx >= 0 && Math.abs(lo + idx * step - home) <= loDist) idx--;
  while (idx < left && Math.abs(lo + (idx + 1) * step - home) > loDist) idx++;
  return idx;
}

/** Smallest grid index `>= right` whose distance from `home` exceeds `loDist`. */
function refineRightStart(range: ScanRange, step: number, loDist: number): number {
  const { lo, home, right, maxIdx } = range;
  let idx =
    loDist < 0
      ? right
      : Math.min(maxIdx + 1, Math.max(right, Math.ceil((home + loDist - lo) / step)));
  while (idx <= maxIdx && Math.abs(lo + idx * step - home) <= loDist) idx++;
  while (idx > right && Math.abs(lo + (idx - 1) * step - home) > loDist) idx--;
  return idx;
}

/** Coarse outward scan over `hi` and every `stride`-th spot in `[lo, hi)`, nearest `home` first. */
function scanCoarse(
  range: ScanRange,
  ok: (k: number) => boolean,
  phase1Limit: number
): { spot: number; dist: number } | undefined {
  const step = BLOCK_METRICS.labelRimStep;
  const stride = BLOCK_METRICS.labelSlideStride;
  const cursor: ScanCursor = {
    lo: range.lo,
    hi: range.hi,
    home: range.home,
    step,
    maxIdx: range.maxIdx,
    dHi: Math.abs(range.hi - range.home),
    hiPending: true,
    lIdx: range.left >= 0 ? range.left - (range.left % stride) : -1,
    rIdx: range.right <= range.maxIdx ? Math.ceil(range.right / stride) * stride : range.maxIdx + 1,
    spot: 0,
    dist: 0,
  };
  while (advanceCursor(cursor, stride)) {
    if (cursor.dist >= phase1Limit) return undefined;
    if (ok(cursor.spot)) return { spot: cursor.spot, dist: cursor.dist };
  }
  return undefined;
}

/** Step-by-step refinement scan over `(firstDist - stride * step, firstDist]` in tie-break order. */
function scanFine(
  range: ScanRange,
  first: number,
  firstDist: number,
  ok: (k: number) => boolean,
  maxDist: number
): number | undefined {
  const step = BLOCK_METRICS.labelRimStep;
  const loDist = firstDist - BLOCK_METRICS.labelSlideStride * step;
  const dHi = Math.abs(range.hi - range.home);
  const cursor: ScanCursor = {
    lo: range.lo,
    hi: range.hi,
    home: range.home,
    step,
    maxIdx: range.maxIdx,
    dHi,
    hiPending: dHi > loDist && dHi <= firstDist,
    lIdx: refineLeftStart(range, step, loDist),
    rIdx: refineRightStart(range, step, loDist),
    spot: 0,
    dist: 0,
  };
  while (advanceCursor(cursor, 1)) {
    if (cursor.dist >= maxDist) return undefined;
    if (cursor.spot === first || ok(cursor.spot)) return cursor.spot;
  }
  return undefined;
}

/**
 * The spot nearest `home` among `hi` and `lo`, `lo + 1`, … below `hi` where `ok` holds (and
 * strictly closer than `maxDist`); ties go to `hi`, then to the lower spot. Every
 * `labelSlideStride`th spot is tried first, and spot by spot is refined only around the first
 * coarse hit; a narrow clear pocket strictly between coarse samples can therefore be skipped.
 */
function nearestSpot(
  lo: number,
  hi: number,
  home: number,
  ok: (k: number) => boolean,
  maxDist = Infinity
): number | undefined {
  const step = BLOCK_METRICS.labelRimStep;
  if (!(lo < hi)) return Math.abs(hi - home) < maxDist && ok(hi) ? hi : undefined;

  let maxIdx = Math.floor((hi - lo) / step);
  while (maxIdx >= 0 && lo + maxIdx * step >= hi) maxIdx--;
  while (lo + (maxIdx + 1) * step < hi) maxIdx++;

  const mid = Math.floor((home - lo) / step);
  const range: ScanRange = {
    lo,
    hi,
    home,
    maxIdx,
    left: Math.min(maxIdx, mid),
    right: Math.max(0, mid + 1),
  };
  const phase1Limit = maxDist + BLOCK_METRICS.labelSlideStride * step;

  const first = scanCoarse(range, ok, phase1Limit);
  if (!first) return undefined;
  return scanFine(range, first.spot, first.dist, ok, maxDist);
}

/** Where a tag goes against its line: centred on it (0), or beside it on either side. */
type Side = -1 | 0 | 1;

interface SlideOutcome<R extends Rect> {
  readonly placed: R | undefined;
  readonly blockedByHead: boolean;
}

/**
 * The tag at `room` slid along `track` to the spot nearest where it is that keeps `g` from
 * every border, is inside no block but its homes, and is over neither head; undefined when
 * there is none. On `side` 0 its centre stays on the line; on -1 or 1 it is moved across the
 * line, to that side of it, until it keeps `g` from it.
 */
function slide<R extends Rect>(
  room: R,
  track: TagTrack,
  g: number,
  field: TagField,
  side: Side = 0,
  maxDist = Infinity
): SlideOutcome<R> {
  const { s, t, headStart, headEnd } = track;
  const len = Math.hypot(t.x - s.x, t.y - s.y);
  if (!(len > 0)) return { placed: undefined, blockedByHead: false };
  const ux = (t.x - s.x) / len;
  const uy = (t.y - s.y) / len;
  const ax = Math.abs(ux);
  const ay = Math.abs(uy);
  const rw2 = room.width / 2;
  const rh2 = room.height / 2;
  const ghw = rw2 + g;
  const ghh = rh2 + g;
  // How far the grown tag on the line reaches along it each side of its centre; beside the
  // line it covers neither tip, so its centre may go anywhere along it.
  const half =
    side === 0 ? Math.min(ax > 0 ? ghw / ax : Infinity, ay > 0 ? ghh / ay : Infinity) : 0;
  const lo = side === 0 ? half + headStart : 0;
  const hi = side === 0 ? len - half - headEnd : len;
  if (lo > hi) return { placed: undefined, blockedByHead: false };

  const home = (room.x + rw2 - s.x) * ux + (room.y + rh2 - s.y) * uy;
  // How far the centre moves across the line: the grown tag's reach across it.
  const off = side * (ghw * ay + ghh * ax);

  const hStart = makeHeadBox(s, ux, uy, ghw, ghh, track.reachStart);
  const hEnd = makeHeadBox(t, -ux, -uy, ghw, ghh, track.reachEnd);
  let blockedByHead = false;

  const k = nearestSpot(
    lo,
    hi,
    home,
    (spot) => {
      // Keep `s + u * spot - perp * off` order identical to v13's original `at()` so exact
      // side=-1 / side=+1 ties in `beside()` never flip from 1-ULP reassociation.
      const x = s.x + ux * spot - uy * off - rw2;
      const y = s.y + uy * spot + ux * off - rh2;
      const cx = x + rw2;
      const cy = y + rh2;
      if (
        (hStart && hitsHead(cx, cy, ux, uy, hStart)) ||
        (hEnd && hitsHead(cx, cy, ux, uy, hEnd))
      ) {
        blockedByHead = true;
        return false;
      }
      // The grown tag as it always was: `x - g` wide `width + 2g`, so its rim is the same too.
      return clearScalar(x - g, y - g, room.width + 2 * g, room.height + 2 * g, field);
    },
    maxDist
  );
  if (k === undefined) return { placed: undefined, blockedByHead };
  return {
    placed: { ...room, x: s.x + ux * k - uy * off - rw2, y: s.y + uy * k + ux * off - rh2 },
    blockedByHead,
  };
}

/** The squared distance between the centres of `a` and `b`. */
const apart = (a: Rect, b: Rect): number =>
  (a.x + a.width / 2 - b.x - b.width / 2) ** 2 + (a.y + a.height / 2 - b.y - b.height / 2) ** 2;

/** The tag slid beside its line, on the side where it moves least (the first on a tie). */
function beside<R extends Rect>(room: R, track: TagTrack, field: TagField): R | undefined {
  const g = BLOCK_METRICS.labelClearance;
  const one = slide(room, track, g, field, -1).placed;
  if (!one) return slide(room, track, g, field, 1).placed;
  const { s, t } = track;
  const len = Math.hypot(t.x - s.x, t.y - s.y);
  if (!(len > 0)) return one;
  const ux = (t.x - s.x) / len;
  const uy = (t.y - s.y) / len;
  const absOff = (room.width / 2 + g) * Math.abs(uy) + (room.height / 2 + g) * Math.abs(ux);
  const pOff = -(room.x + room.width / 2 - s.x) * uy + (room.y + room.height / 2 - s.y) * ux;
  const maxD2 = apart(one, room) - (absOff - pOff) * (absOff - pOff);
  if (!(maxD2 > 0)) return one;
  const other = slide(room, track, g, field, 1, Math.sqrt(maxD2) + 1e-6).placed;
  if (!other) return one;
  return apart(other, room) < apart(one, room) ? other : one;
}

const NO_HEAD: MarkerReach = { back: 0, side: 0 };

/**
 * The tag `room` (centred on the edge) as placed: where it is when it crosses no block border
 * and is inside no block but its homes. Else slid along the edge to the nearest spot that is
 * and is over neither arrowhead, keeping the clearance from the borders where the edge has room
 * for it; else beside the line; else slid as far only as leaves the heads' tips in view (it may
 * then cover a corner of a head); else where it is.
 */
export function clearTag<R extends Rect>(room: R, track: TagTrack, field: TagField): R {
  if (clearScalar(room.x, room.y, room.width, room.height, field)) return room;
  const g = BLOCK_METRICS.labelClearance;
  const cleared = slide(room, track, g, field);
  if (cleared.placed) return cleared.placed;
  const tight = slide(room, track, 0, field);
  if (tight.placed) return tight.placed;
  const side = beside(room, track, field);
  if (side) return side;
  if (!cleared.blockedByHead && !tight.blockedByHead) return room;
  const tips = { ...track, reachStart: NO_HEAD, reachEnd: NO_HEAD };
  if (cleared.blockedByHead) {
    const tipCleared = slide(room, tips, g, field).placed;
    if (tipCleared) return tipCleared;
  }
  if (tight.blockedByHead) {
    const tipTight = slide(room, tips, 0, field).placed;
    if (tipTight) return tipTight;
  }
  return room;
}

/** The blocks `e`'s tag may sit inside: its ends and the composites that hold both. */
function homesOf(
  e: BlockEdgeLayout,
  blocks: readonly BlockNodeLayout[],
  indexById: ReadonlyMap<string, number>
): Set<BlockNodeLayout> {
  const homes = new Set<BlockNodeLayout>();
  const si = indexById.get(e.start);
  const ei = indexById.get(e.end);
  const startBlock = si !== undefined ? blocks[si] : undefined;
  const endBlock = ei !== undefined ? blocks[ei] : undefined;
  if (startBlock) homes.add(startBlock);
  if (endBlock) homes.add(endBlock);
  if (!startBlock || !endBlock) return homes;
  if (startBlock.parent === undefined && endBlock.parent === undefined) return homes;
  const fromLineage = new Set<BlockNodeLayout>();
  for (let at: number | undefined = si; at !== undefined && blocks[at]; at = blocks[at]!.parent) {
    fromLineage.add(blocks[at]!);
  }
  for (let at: number | undefined = ei; at !== undefined && blocks[at]; at = blocks[at]!.parent) {
    const b = blocks[at]!;
    if (fromLineage.has(b)) homes.add(b);
  }
  return homes;
}

interface SweepBox {
  readonly x0: number;
  readonly y0: number;
  readonly x1: number;
  readonly y1: number;
}

const boxMeetsSweep = (b: Rect, q: SweepBox): boolean =>
  q.x0 < b.x + b.width && b.x < q.x1 && q.y0 < b.y + b.height && b.y < q.y1;

const clampCell = (v: number, origin: number, invCell: number, limit: number): number =>
  Math.max(0, Math.min(limit, Math.floor((v - origin) * invCell)));

/** Lightweight 2D grid over drawn blocks for sub-linear per-edge candidate queries. */
interface SpatialGrid {
  readonly blocks: readonly BlockNodeLayout[];
  readonly originX: number;
  readonly originY: number;
  readonly maxX: number;
  readonly maxY: number;
  readonly cols: number;
  readonly rows: number;
  readonly invCellW: number;
  readonly invCellH: number;
  readonly buckets: (number[] | undefined)[];
  readonly large: BlockNodeLayout[];
  readonly seen: Int32Array;
  queryId: number;
}

function drawnExtent(blocks: readonly BlockNodeLayout[]) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let sumW = 0;
  let sumH = 0;
  let count = 0;
  for (const b of blocks) {
    if (!b.outline) continue;
    const { x, y, width, height } = b.box;
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x + width);
    maxY = Math.max(maxY, y + height);
    sumW += width;
    sumH += height;
    count++;
  }
  return { minX, minY, maxX, maxY, sumW, sumH, count };
}

function insertIntoGrid(grid: SpatialGrid, blockIdx: number, b: BlockNodeLayout): void {
  const { x, y, width, height } = b.box;
  const cx0 = clampCell(x, grid.originX, grid.invCellW, grid.cols - 1);
  const cx1 = clampCell(x + width, grid.originX, grid.invCellW, grid.cols - 1);
  const cy0 = clampCell(y, grid.originY, grid.invCellH, grid.rows - 1);
  const cy1 = clampCell(y + height, grid.originY, grid.invCellH, grid.rows - 1);
  if ((cx1 - cx0 + 1) * (cy1 - cy0 + 1) > TAG_SPATIAL.overflowCells) {
    grid.large.push(b);
    return;
  }
  for (let cy = cy0; cy <= cy1; cy++) {
    const rowBase = cy * grid.cols;
    for (let cx = cx0; cx <= cx1; cx++) {
      const idx = rowBase + cx;
      let bucket = grid.buckets[idx];
      if (!bucket) grid.buckets[idx] = bucket = [];
      bucket.push(blockIdx);
    }
  }
}

function buildSpatialGrid(blocks: readonly BlockNodeLayout[]): SpatialGrid | undefined {
  const { minX, minY, maxX, maxY, sumW, sumH, count } = drawnExtent(blocks);
  if (count === 0) return undefined;
  const spanX = maxX - minX;
  const spanY = maxY - minY;
  const cellW = Math.max(1, (sumW / count) * 2);
  const cellH = Math.max(1, (sumH / count) * 2);
  const cols = Math.max(1, Math.min(TAG_SPATIAL.maxDim, Math.ceil(spanX / cellW)));
  const rows = Math.max(1, Math.min(TAG_SPATIAL.maxDim, Math.ceil(spanY / cellH)));
  const grid: SpatialGrid = {
    blocks,
    originX: minX,
    originY: minY,
    maxX,
    maxY,
    cols,
    rows,
    invCellW: spanX > 0 ? cols / spanX : 0,
    invCellH: spanY > 0 ? rows / spanY : 0,
    buckets: new Array<number[] | undefined>(cols * rows),
    large: [],
    seen: new Int32Array(blocks.length),
    queryId: 0,
  };
  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i]!;
    if (b.outline) insertIntoGrid(grid, i, b);
  }
  return grid;
}

function collectBucket(
  grid: SpatialGrid,
  bucket: readonly number[],
  q: SweepBox,
  out: BlockNodeLayout[]
): void {
  const qid = grid.queryId;
  for (const idx of bucket) {
    if (grid.seen[idx] === qid) continue;
    grid.seen[idx] = qid;
    const b = grid.blocks[idx]!;
    if (boxMeetsSweep(b.box, q)) out.push(b);
  }
}

function querySpatialGrid(grid: SpatialGrid, q: SweepBox, out: BlockNodeLayout[]): void {
  out.length = 0;
  if (q.x1 <= grid.originX || q.x0 >= grid.maxX || q.y1 <= grid.originY || q.y0 >= grid.maxY) {
    return;
  }
  grid.queryId++;
  const cx0 = clampCell(q.x0, grid.originX, grid.invCellW, grid.cols - 1);
  const cx1 = clampCell(q.x1, grid.originX, grid.invCellW, grid.cols - 1);
  const cy0 = clampCell(q.y0, grid.originY, grid.invCellH, grid.rows - 1);
  const cy1 = clampCell(q.y1, grid.originY, grid.invCellH, grid.rows - 1);
  for (let cy = cy0; cy <= cy1; cy++) {
    const rowBase = cy * grid.cols;
    for (let cx = cx0; cx <= cx1; cx++) {
      const bucket = grid.buckets[rowBase + cx];
      if (bucket) collectBucket(grid, bucket, q, out);
    }
  }
  for (const b of grid.large) {
    if (boxMeetsSweep(b.box, q)) out.push(b);
  }
}

function filterBlocks(
  blocks: readonly BlockNodeLayout[],
  q: SweepBox,
  out: BlockNodeLayout[]
): void {
  out.length = 0;
  for (const b of blocks) {
    if (b.outline && boxMeetsSweep(b.box, q)) out.push(b);
  }
}

/** Bounds covering every candidate grown box `clearTag` can test for `room` along `s → t`. */
function sweepBounds(room: Rect, s: Point, t: Point): SweepBox {
  const len = Math.hypot(t.x - s.x, t.y - s.y);
  if (!(len > 0)) {
    return { x0: room.x, y0: room.y, x1: room.x + room.width, y1: room.y + room.height };
  }
  const g = BLOCK_METRICS.labelClearance;
  const hw = room.width / 2 + g;
  const hh = room.height / 2 + g;
  const ax = Math.abs(t.x - s.x) / len;
  const ay = Math.abs(t.y - s.y) / len;
  const maxOff = hw * ay + hh * ax;
  const padX = hw + ay * maxOff;
  const padY = hh + ax * maxOff;
  return {
    x0: Math.min(room.x, Math.min(s.x, t.x) - padX),
    y0: Math.min(room.y, Math.min(s.y, t.y) - padY),
    x1: Math.max(room.x + room.width, Math.max(s.x, t.x) + padX),
    y1: Math.max(room.y + room.height, Math.max(s.y, t.y) + padY),
  };
}

function buildIdIndex(blocks: readonly BlockNodeLayout[]): Map<string, number> {
  const map = new Map<string, number>();
  for (let i = 0; i < blocks.length; i++) {
    const id = blocks[i]!.id;
    if (!map.has(id)) map.set(id, i);
  }
  return map;
}

function placeEdgeTag(
  e: BlockEdgeLayout,
  blocks: readonly BlockNodeLayout[],
  heads: Arrowheads,
  idIndex: ReadonlyMap<string, number>,
  grid: SpatialGrid | undefined,
  nearby: BlockNodeLayout[]
): BlockEdgeLayout {
  if (e.kind !== 'line' || !e.label) return e;
  const s = e.points[0]!;
  const t = e.points[e.points.length - 1]!;
  const sweep = sweepBounds(e.label, s, t);
  if (grid) querySpatialGrid(grid, sweep, nearby);
  else filterBlocks(blocks, sweep, nearby);

  const track: TagTrack = {
    s,
    t,
    headStart: markerTrim(e.arrowTypeStart, heads),
    headEnd: markerTrim(e.arrowTypeEnd, heads),
    reachStart: markerReach(e.arrowTypeStart, heads),
    reachEnd: markerReach(e.arrowTypeEnd, heads),
  };
  const label = clearTag(e.label, track, { blocks: nearby, homes: homesOf(e, blocks, idIndex) });
  return label === e.label ? e : { ...e, label };
}

/** Every straight edge's tag placed by {@link clearTag}; loops and edges without one as they are. */
export function clearTags(
  edges: readonly BlockEdgeLayout[],
  blocks: readonly BlockNodeLayout[],
  heads: Arrowheads | (() => Arrowheads),
  indexById?: ReadonlyMap<string, number>
): readonly BlockEdgeLayout[] {
  let labelledCount = 0;
  for (const e of edges) {
    if (e.kind === 'line' && e.label) labelledCount++;
  }
  if (labelledCount === 0) return edges;

  const resolvedHeads = typeof heads === 'function' ? heads() : heads;
  const idIndex = indexById ?? buildIdIndex(blocks);
  const grid =
    labelledCount > 1 && blocks.length > TAG_SPATIAL.minBlocks
      ? buildSpatialGrid(blocks)
      : undefined;
  const nearby: BlockNodeLayout[] = [];
  const out = new Array<BlockEdgeLayout>(edges.length);
  for (let i = 0; i < edges.length; i++) {
    out[i] = placeEdgeTag(edges[i]!, blocks, resolvedHeads, idIndex, grid, nearby);
  }
  return out;
}
