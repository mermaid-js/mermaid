import { XYCHART_METRICS } from './metrics.ts';
import { clamp, finiteValue } from './walk.ts';
import type { Rect, Segment, XyErrorBar } from './types.ts';
import type { XyChartInterval, XyChartPlot } from '../model.ts';

/** The plot box along one axis's direction. */
type Span = readonly [lo: number, hi: number];

export interface ErrorBarFrame {
  readonly box: Rect;
  readonly horizontal: boolean;
  /** The room one data point has along the data axis: the caps are a share of it. */
  readonly band: number;
  /** The data axis's scale. */
  readonly along: (x: string) => number;
  /** The value axis's scale. */
  readonly across: (y: number) => number;
}

interface Frame {
  readonly along: Span;
  readonly across: Span;
  readonly half: number;
  readonly horizontal: boolean;
}

const within = (v: number, [lo, hi]: Span) => v >= lo - 1e-6 && v <= hi + 1e-6;

/** The whisker at `at` from `low` to `high`, or nothing when none of it is in the plot. */
function whisker(
  datum: number,
  { lower, upper }: XyChartInterval,
  [at, low, high]: readonly [number, number, number],
  { along, across, half, horizontal }: Frame
): XyErrorBar | undefined {
  if (!within(at, along)) return undefined;
  if (Math.max(low, high) < across[0] || Math.min(low, high) > across[1]) return undefined;
  const from = clamp(low, ...across);
  const to = clamp(high, ...across);
  const c0 = clamp(at - half, ...along);
  const c1 = clamp(at + half, ...along);
  const line = (a0: number, v0: number, a1: number, v1: number): Segment =>
    horizontal ? { x1: v0, y1: a0, x2: v1, y2: a1 } : { x1: a0, y1: v0, x2: a1, y2: v1 };
  const caps = [low, high].filter((v) => within(v, across)).map((v) => line(c0, v, c1, v));
  const [a, b] = [Math.min(from, to), Math.max(from, to)];
  return {
    datum,
    lower,
    upper,
    segments: [line(at, from, at, to), ...caps],
    box: horizontal
      ? { x: a, y: c0, width: b - a, height: c1 - c0 }
      : { x: c0, y: a, width: c1 - c0, height: b - a },
  };
}

export function errorBars(plot: XyChartPlot, f: ErrorBarFrame): XyErrorBar[] {
  const intervals = plot.errorBars;
  if (!intervals) return [];
  const { x, y, width, height } = f.box;
  const xs: Span = [x, x + width];
  const ys: Span = [y, y + height];
  const { errorBarCapRatio, errorBarMaxCap } = XYCHART_METRICS;
  const frame: Frame = {
    along: f.horizontal ? ys : xs,
    across: f.horizontal ? xs : ys,
    half: Math.min(Math.abs(f.band) * errorBarCapRatio, errorBarMaxCap),
    horizontal: f.horizontal,
  };
  return plot.data.flatMap((d, datum) => {
    const interval = intervals[datum];
    if (d.y === undefined || !interval) return [];
    const points = [
      f.along(d.x),
      f.across(finiteValue(interval.lower)),
      f.across(finiteValue(interval.upper)),
    ] as const;
    return whisker(datum, interval, points, frame) ?? [];
  });
}
