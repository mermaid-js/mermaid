/**
 * Collision avoidance for XY chart bar data labels and line point labels (#1374): keeps labels
 * clear of line segments, point labels, and one another. A label whose default position is already
 * clear stays untouched. Uses a bounded 1D spatial grid along the category axis so layout stays
 * O(n) on large or densely packed stress charts. All lengths come from `XYCHART_METRICS`.
 */
import { clipSegment } from '@mermaid-js/shared/layout/segment-clip';
import { XYCHART_METRICS } from './metrics.ts';
import { place, type Measured } from './text.ts';
import type { Point, Rect, Segment, XyBar, XyLinePoint, XyText } from './types.ts';

const {
  dataLabelMargin,
  labelClearance,
  labelNudgeStep,
  labelMaxNudgeSteps,
  labelGridMinCell,
  labelGridCellCap,
  labelGridMaxSpan,
  pointLabelOffset,
  pointLabelStep,
} = XYCHART_METRICS;

/** A drawn line segment (or single-point dot) with its half stroke width. */
export interface LineObstacle {
  readonly segment: Segment;
  readonly halfStroke: number;
  readonly a: Point;
  readonly b: Point;
}

/** A line point and its measured point label, before collision resolution. */
export interface PendingPointLabel {
  readonly point: XyLinePoint;
  readonly measured: Measured;
}

/** Extracts line segments (and isolated single-point dots) from a plot's possibly gapped points. */
export function lineObstacles(
  all: readonly (XyLinePoint | undefined)[],
  strokeWidth: number
): LineObstacle[] {
  const halfStroke = strokeWidth / 2;
  const out: LineObstacle[] = [];
  for (let i = 0; i < all.length; i++) {
    const cur = all[i];
    if (!cur) continue;
    const next = all[i + 1];
    if (next) {
      out.push({
        segment: { x1: cur.x, y1: cur.y, x2: next.x, y2: next.y },
        halfStroke,
        a: cur,
        b: next,
      });
    } else if (!all[i - 1]) {
      out.push({
        segment: { x1: cur.x, y1: cur.y, x2: cur.x, y2: cur.y },
        halfStroke,
        a: cur,
        b: cur,
      });
    }
  }
  return out;
}

/** Whether `a` and `b` overlap when inflated by `gap` (0 for strict interior intersection). */
function boxesOverlap(a: Rect, b: Rect, gap: number): boolean {
  return (
    a.x - gap < b.x + b.width &&
    a.x + a.width + gap > b.x &&
    a.y - gap < b.y + b.height &&
    a.y + a.height + gap > b.y
  );
}

/** Whether `inner` fits within `outer` on both axes. */
const fitsWithin = (inner: Rect, outer: Rect): boolean =>
  inner.x >= outer.x &&
  inner.x + inner.width <= outer.x + outer.width &&
  inner.y >= outer.y &&
  inner.y + inner.height <= outer.y + outer.height;

/** Whether segment `s` intersects `r` inflated by `pad` on every side. */
function segmentHitsRect(s: Segment, r: Rect, pad: number): boolean {
  return (
    clipSegment(
      { x: s.x1, y: s.y1 },
      { x: s.x2 - s.x1, y: s.y2 - s.y1 },
      {
        x0: r.x - pad,
        y0: r.y - pad,
        x1: r.x + r.width + pad,
        y1: r.y + r.height + pad,
      }
    ) !== undefined
  );
}

const samePoint = (a: Point, b: Point): boolean => a.x === b.x && a.y === b.y;

/** Bounding box of a line obstacle inflated by its clearance. */
function lineBounds(l: LineObstacle): Rect {
  const pad = l.halfStroke + labelClearance;
  const x0 = Math.min(l.segment.x1, l.segment.x2) - pad;
  const y0 = Math.min(l.segment.y1, l.segment.y2) - pad;
  const x1 = Math.max(l.segment.x1, l.segment.x2) + pad;
  const y1 = Math.max(l.segment.y1, l.segment.y2) + pad;
  return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
}

/**
 * Bounded 1D spatial grid along the category axis (`x` when vertical, `y` when horizontal). Each
 * bucket holds at most `labelGridCellCap` items, and items spanning more than `labelGridMaxSpan`
 * buckets go to an overflow list, keeping insertion and query O(1) on normal and stress charts.
 */
export class ObstacleGrid<T> {
  private readonly start: number;
  private readonly cell: number;
  private readonly buckets = new Map<number, T[]>();
  private readonly overflow: T[] = [];

  constructor(
    plot: Rect,
    private readonly horizontal: boolean,
    expectedItems: number
  ) {
    const span = horizontal ? plot.height : plot.width;
    this.start = horizontal ? plot.y : plot.x;
    this.cell = Math.max(labelGridMinCell, span / Math.max(1, expectedItems));
  }

  private range(r: Rect, pad: number): [number, number] {
    const lo = this.horizontal ? r.y : r.x;
    const size = this.horizontal ? r.height : r.width;
    const c0 = Math.floor((lo - pad - this.start) / this.cell);
    const c1 = Math.floor((lo + size + pad - this.start) / this.cell);
    return [c0, c1];
  }

  add(item: T, box: Rect): void {
    const [c0, c1] = this.range(box, 0);
    if (c1 - c0 + 1 > labelGridMaxSpan) {
      if (this.overflow.length < labelGridCellCap) this.overflow.push(item);
      return;
    }
    for (let c = c0; c <= c1; c++) {
      let bucket = this.buckets.get(c);
      if (!bucket) {
        bucket = [];
        this.buckets.set(c, bucket);
      }
      if (bucket.length < labelGridCellCap) bucket.push(item);
    }
  }

  query(box: Rect, pad: number): T[] {
    const seen = new Set<T>();
    for (const item of this.overflow) seen.add(item);
    const [c0, c1] = this.range(box, pad);
    const limit = Math.min(c1, c0 + labelGridMaxSpan);
    for (let c = c0; c <= limit; c++) {
      const bucket = this.buckets.get(c);
      if (!bucket) continue;
      for (const item of bucket) seen.add(item);
    }
    return [...seen];
  }
}

/** Obstacle hits split into primary (bars, other labels, other lines) and own incident segments. */
interface HitScore {
  readonly primary: number;
  readonly incident: number;
}

/** Spatial index over line segments and label boxes for O(1) collision queries. */
export class CollisionIndex {
  readonly lines: ObstacleGrid<LineObstacle>;
  readonly boxes: ObstacleGrid<Rect>;
  readonly hasLines: boolean;
  hasBoxes = false;

  constructor(
    plot: Rect,
    horizontal: boolean,
    lineList: readonly LineObstacle[],
    expectedBoxes: number
  ) {
    this.lines = new ObstacleGrid<LineObstacle>(plot, horizontal, lineList.length);
    this.boxes = new ObstacleGrid<Rect>(plot, horizontal, expectedBoxes);
    this.hasLines = lineList.length > 0;
    for (const l of lineList) this.lines.add(l, lineBounds(l));
  }

  addBox(box: Rect): void {
    this.boxes.add(box, box);
    this.hasBoxes = true;
  }
}

/** Counts hits of `box` against line obstacles in `index`. */
function lineHits(index: CollisionIndex, box: Rect, ownPoint?: Point): HitScore {
  if (!index.hasLines) return { primary: 0, incident: 0 };
  let primary = 0;
  let incident = 0;
  for (const l of index.lines.query(box, labelClearance)) {
    const isOwn = ownPoint !== undefined && (samePoint(l.a, ownPoint) || samePoint(l.b, ownPoint));
    const pad = isOwn ? l.halfStroke : l.halfStroke + labelClearance;
    if (!segmentHitsRect(l.segment, box, pad)) continue;
    if (isOwn) incident++;
    else primary++;
  }
  return { primary, incident };
}

/** Counts hits of `box` against occupied label boxes in `index`. */
function boxHits(index: CollisionIndex, box: Rect): number {
  if (!index.hasBoxes) return 0;
  let count = 0;
  for (const b of index.boxes.query(box, labelClearance))
    if (boxesOverlap(box, b, labelClearance)) count++;
  return count;
}

/** Combined obstacle score for `box`. */
function scoreBox(index: CollisionIndex, box: Rect, ownPoint?: Point): HitScore {
  const lh = lineHits(index, box, ownPoint);
  return { primary: lh.primary + boxHits(index, box), incident: lh.incident };
}

export interface BarLabelPlaceInput {
  readonly measured: Measured;
  readonly bar: XyBar;
  readonly horizontal: boolean;
  /** True when the bar's value tip is at its bottom (vertical) or left (horizontal) edge. */
  readonly tipReversed: boolean;
  readonly preferOutside: boolean;
  /** True when the bar is too short to fit the uniform font size inside, so it flips outside. */
  readonly forceOutside?: boolean;
  readonly plot: Rect;
  readonly index: CollisionIndex;
  readonly laterBars: ObstacleGrid<Rect> | undefined;
}

function placeHorizontalBarLabel(
  m: Measured,
  bar: XyBar,
  tipReversed: boolean,
  offset: number,
  outside: boolean
): XyText {
  const y = bar.y + bar.height / 2;
  const dir = outside ? 1 : -1;
  if (tipReversed) {
    return place(m, { x: bar.x - dir * offset, y }, outside ? 'end' : 'start', 'middle');
  }
  return place(m, { x: bar.x + bar.width + dir * offset, y }, outside ? 'start' : 'end', 'middle');
}

function placeVerticalBarLabel(
  m: Measured,
  bar: XyBar,
  tipReversed: boolean,
  offset: number,
  outside: boolean
): XyText {
  const x = bar.x + bar.width / 2;
  const dir = outside ? 1 : -1;
  if (tipReversed) {
    const y = bar.y + bar.height + dir * offset;
    return place(m, { x, y }, 'middle', outside ? 'hanging' : 'alphabetic');
  }
  const y = bar.y - dir * offset;
  return place(m, { x, y }, 'middle', outside ? 'alphabetic' : 'hanging');
}

/** Places a bar data label at `offset` from the bar's value tip, either inside or outside. */
function placeBarLabel(
  spec: BarLabelPlaceInput,
  offset: number,
  outside: boolean,
  markOutside?: boolean
): XyText {
  const placed = spec.horizontal
    ? placeHorizontalBarLabel(spec.measured, spec.bar, spec.tipReversed, offset, outside)
    : placeVerticalBarLabel(spec.measured, spec.bar, spec.tipReversed, offset, outside);
  return markOutside === undefined ? placed : { ...placed, outside: markOutside };
}

/** Candidates inside `bar` moving away from its value tip in bounded steps. */
function insideBarCandidates(
  spec: BarLabelPlaceInput,
  startOffset: number,
  markOutside?: boolean
): XyText[] {
  const span = spec.horizontal ? spec.bar.width : spec.bar.height;
  const step = Math.max(labelNudgeStep, (span - startOffset) / labelMaxNudgeSteps);
  const out: XyText[] = [];
  for (let off = startOffset; off <= span; off += step) {
    const c = placeBarLabel(spec, off, false, markOutside);
    if (fitsWithin(c.box, spec.bar)) out.push(c);
  }
  return out;
}

/** Candidates outside `bar`'s tip that stay inside `plot`. */
function outsideBarCandidates(
  spec: BarLabelPlaceInput,
  startOffset: number,
  markOutside?: boolean
): XyText[] {
  const out: XyText[] = [];
  const offsets = [startOffset, startOffset + labelNudgeStep, startOffset + 2 * labelNudgeStep];
  for (const off of offsets) {
    const c = placeBarLabel(spec, off, true, markOutside);
    if (fitsWithin(c.box, spec.plot)) out.push(c);
  }
  return out;
}

function coveredBy(box: Rect, laterBars: ObstacleGrid<Rect> | undefined): boolean {
  if (!laterBars) return false;
  return laterBars.query(box, 0).some((b) => boxesOverlap(box, b, 0));
}

interface CandidateSearch {
  readonly clear: XyText | undefined;
  readonly coveredClear: XyText | undefined;
  readonly best: XyText;
  readonly bestScore: number;
}

/** Scans `candidates` for the first uncovered zero-hit placement, tracking best fallback. */
function scanBarCandidates(
  candidates: readonly XyText[],
  index: CollisionIndex,
  laterBars: ObstacleGrid<Rect> | undefined,
  best: XyText,
  bestScore: number
): CandidateSearch {
  let coveredClear: XyText | undefined;
  let curBest = best;
  let curScore = bestScore;
  for (const candidate of candidates) {
    const score = scoreBox(index, candidate.box).primary;
    if (score === 0) {
      if (!coveredBy(candidate.box, laterBars))
        return { clear: candidate, coveredClear, best: curBest, bestScore: curScore };
      coveredClear ??= candidate;
    } else if (score < curScore) {
      curBest = candidate;
      curScore = score;
    }
  }
  return { clear: undefined, coveredClear, best: curBest, bestScore: curScore };
}

function outsideFitsPlot(box: Rect, input: BarLabelPlaceInput): boolean {
  const { plot, horizontal, tipReversed } = input;
  if (horizontal) return tipReversed ? box.x >= plot.x : box.x + box.width <= plot.x + plot.width;
  return tipReversed ? box.y + box.height <= plot.y + plot.height : box.y >= plot.y;
}

function placeInsideFallback(input: BarLabelPlaceInput): XyText {
  const { index, laterBars } = input;
  const def = placeBarLabel(input, dataLabelMargin, false, false);
  const defHits = scoreBox(index, def.box).primary;
  if (defHits === 0) return def;
  const alts = insideBarCandidates(input, dataLabelMargin + labelNudgeStep, false);
  const found = scanBarCandidates(alts, index, laterBars, def, defHits);
  return found.clear ?? found.coveredClear ?? found.best;
}

function placeForcedOutside(input: BarLabelPlaceInput): XyText {
  const { index, laterBars } = input;
  const def = placeBarLabel(input, dataLabelMargin, true, true);
  const defHits = scoreBox(index, def.box).primary;
  if (defHits === 0) return def;
  const alts = outsideBarCandidates(input, dataLabelMargin + labelNudgeStep, true);
  const found = scanBarCandidates(alts, index, laterBars, def, defHits);
  return found.clear ?? found.coveredClear ?? found.best;
}

/**
 * Places one bar data label: moves an outside label inside its bar when it would cross outside
 * the plot box (D860, #1439); otherwise keeps the default position when clear of lines and other
 * labels, or prefers an uncovered clear spot on the preferred side, then an uncovered clear spot
 * on the opposite side (marking `outside` for D749 ink contrast), then a clear preferred-side
 * spot behind a later bar, and finally the fewest-collision candidate.
 */
export function placeBarDataLabel(input: BarLabelPlaceInput): XyText {
  if (input.forceOutside) return placeForcedOutside(input);
  const { preferOutside, index, laterBars } = input;
  const def = placeBarLabel(input, dataLabelMargin, preferOutside);
  if (preferOutside && !outsideFitsPlot(def.box, input)) return placeInsideFallback(input);
  const defHits = scoreBox(index, def.box).primary;
  if (defHits === 0) return def;

  const preferred = preferOutside
    ? outsideBarCandidates(input, dataLabelMargin + labelNudgeStep)
    : insideBarCandidates(input, dataLabelMargin + labelNudgeStep);
  const first = scanBarCandidates(preferred, index, laterBars, def, defHits);
  if (first.clear) return first.clear;

  const opposite = preferOutside
    ? insideBarCandidates(input, dataLabelMargin, false)
    : outsideBarCandidates(input, dataLabelMargin, true);
  const second = scanBarCandidates(opposite, index, laterBars, first.best, first.bestScore);
  if (second.clear) return second.clear;
  return first.coveredClear ?? second.best;
}

/** Default placement of a line point label (v12: 10 px above, or 10 px right when horizontal). */
export function defaultPointLabel(p: Point, m: Measured, horizontal: boolean): XyText {
  return horizontal
    ? place(m, { x: p.x + pointLabelOffset, y: p.y }, 'start', 'middle')
    : place(m, { x: p.x, y: p.y - pointLabelOffset }, 'middle', 'middle');
}

/** Alternative placements around a line point when the default collides. */
function pointLabelAlternatives(p: Point, m: Measured, horizontal: boolean): XyText[] {
  const far = pointLabelOffset + pointLabelStep;
  const farther = pointLabelOffset + 2 * pointLabelStep;
  if (horizontal) {
    return [
      place(m, { x: p.x - pointLabelOffset, y: p.y }, 'end', 'middle'),
      place(m, { x: p.x, y: p.y - pointLabelOffset }, 'middle', 'middle'),
      place(m, { x: p.x, y: p.y + pointLabelOffset }, 'middle', 'middle'),
      place(m, { x: p.x + far, y: p.y }, 'start', 'middle'),
      place(m, { x: p.x - far, y: p.y }, 'end', 'middle'),
      place(m, { x: p.x, y: p.y - far }, 'middle', 'middle'),
      place(m, { x: p.x, y: p.y + far }, 'middle', 'middle'),
    ];
  }
  return [
    place(m, { x: p.x, y: p.y + pointLabelOffset }, 'middle', 'middle'),
    place(m, { x: p.x, y: p.y - far }, 'middle', 'middle'),
    place(m, { x: p.x, y: p.y + far }, 'middle', 'middle'),
    place(m, { x: p.x + pointLabelOffset, y: p.y }, 'start', 'middle'),
    place(m, { x: p.x - pointLabelOffset, y: p.y }, 'end', 'middle'),
    place(m, { x: p.x, y: p.y - farther }, 'middle', 'middle'),
    place(m, { x: p.x, y: p.y + farther }, 'middle', 'middle'),
  ];
}

export interface PointLabelResolveInput {
  readonly pending: readonly PendingPointLabel[];
  readonly horizontal: boolean;
  readonly plot: Rect;
  readonly canvas: Rect;
  readonly index: CollisionIndex;
}

const betterScore = (a: HitScore, b: HitScore): boolean =>
  a.primary < b.primary || (a.primary === b.primary && a.incident < b.incident);

/**
 * Resolves a line plot's point labels against bar data labels, other point labels, and line
 * segments. Adds each chosen label's box to `index`.
 */
export function resolvePointLabels(input: PointLabelResolveInput): XyText[] {
  const { pending, horizontal, index } = input;
  const out: XyText[] = [];
  for (const { point, measured } of pending) {
    const def = defaultPointLabel(point, measured, horizontal);
    const defScore = scoreBox(index, def.box, point);
    const chosen =
      defScore.primary === 0
        ? def
        : pickPointCandidate(
            def,
            defScore,
            pointLabelAlternatives(point, measured, horizontal),
            point,
            input
          );
    out.push(chosen);
    index.addBox(chosen.box);
  }
  return out;
}

function pickPointCandidate(
  def: XyText,
  defScore: HitScore,
  alts: readonly XyText[],
  point: Point,
  ctx: Pick<PointLabelResolveInput, 'plot' | 'canvas' | 'index'>
): XyText {
  const { plot, canvas, index } = ctx;
  let best = def;
  let bestScore = defScore;
  let clearInCanvas: XyText | undefined;
  for (const candidate of alts) {
    if (!fitsWithin(candidate.box, canvas)) continue;
    const score = scoreBox(index, candidate.box, point);
    if (score.primary === 0 && score.incident === 0) {
      if (fitsWithin(candidate.box, plot)) return candidate;
      clearInCanvas ??= candidate;
    }
    if (betterScore(score, bestScore)) {
      best = candidate;
      bestScore = score;
    }
  }
  return clearInCanvas ?? best;
}
