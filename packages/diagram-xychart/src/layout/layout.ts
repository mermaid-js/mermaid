/**
 * The XY chart custom layout (spec #426 T3, `layoutKind: 'custom'`): `XyChartModel` in,
 * `XyChartLayout` out. It is v12's chart builder (`chartBuilder/orchestrator.ts` and its
 * components) without d3 or the DOM: every text is measured first through the injected measurer
 * (core label layout for what the author writes, D385), then space is handed out in v12's order:
 * the plot's reserved share, the title, the x axis, the y axis, the legend, and the rest to the
 * plot. Bars, lines, point labels and data labels follow v12's components and renderer. Lengths
 * come from the `xyChart` config, the measurer and the metrics table (pitfall 13).
 *
 * Changed from v12 by decision:
 * - each bar plot's data labels are its own values, not plot 0's (D382);
 * - a missing value draws no bar, point or label (`XYCHART_MISSING_VALUE`); an empty range maps
 *   every value to the axis middle (`XYCHART_EMPTY_RANGE`); one warning per kind (D383);
 * - a bar with no room for its data label gets none, and the others are drawn at the smallest
 *   size that fits them, one size for every bar plot of the chart, capped at
 *   `yAxis.labelFontSize`; `XYCHART_LABEL_TOO_SMALL` when no bar of the chart has room
 *   (D611, D748, D857);
 * - when the y-axis domain spans zero (`min < 0 && max >= 0`), bars run from zero to their value
 *   and negative bar labels anchor near the value tip; bar data labels and line point labels move
 *   clear of colliding line segments and one another (D857, #1374);
 * - a legend name of several lines (D385) pushes the rows after it down by its extra lines;
 * - by the T3 invariant ("bars inside the plot box from axis to value"), not a D-id: a bar is
 *   held inside the plot box, where v12 drew a value past an end of the range with a negative
 *   size or out of the plot; and legend markers get no data labels (v12 labelled every `rect`,
 *   `xychartRenderer.ts:102`). Both are maintainer choices (`GAPS.md` #509).
 */
import type { RenderContext, Warning } from '@mermaid-js/core';
import type { Size } from '@mermaid-js/core/layout';
import type { AstId } from '@mermaid-js/core/parser-kit';
import type { FontKey } from '@mermaid-js/core/text';
import { errorBars } from './error-bars.ts';
import { RectUnion } from '@mermaid-js/shared/layout';
import type { Sides } from '@mermaid-js/shared/layout/segment-clip';
import { readLabel } from '@mermaid-js/core/text/markdown-warning';
import { ignoreWarning, XYCHART_SECTION, xyChartOptions, type XyChartOptions } from '../config.ts';
import type { XyChartModel, XyChartPlot } from '../model.ts';
import { Axis, type AxisData } from './axis.ts';
import {
  CollisionIndex,
  ObstacleGrid,
  defaultPointLabel,
  lineObstacles,
  placeBarDataLabel,
  resolvePointLabels,
  type LineObstacle,
  type PendingPointLabel,
} from './clear.ts';
import { NORMAL_WEIGHT, XYCHART_METRICS } from './metrics.ts';
import { linePath } from './scale.ts';
import { place, textMeasure, type Measured, type TextMeasure } from './text.ts';
import type {
  Point,
  Rect,
  XyBar,
  XyBarPlotLayout,
  XyChartLayout,
  XyLinePlotLayout,
  XyLinePoint,
  XyPlotLayout,
  XyText,
} from './types.ts';
import { Legend } from './legend.ts';
import { clamp, finiteValue, spansZero, visitDrawn, type UnboundedLayout } from './walk.ts';

/** What the layout reads from the render context. */
export type XyChartLayoutContext = Pick<RenderContext, 'config' | 'measurer' | 'theme'> &
  Partial<Pick<RenderContext, 'inline' | 'warn'>>;

export const XYCHART_MISSING_VALUE = 'XYCHART_MISSING_VALUE';
export const XYCHART_EMPTY_RANGE = 'XYCHART_EMPTY_RANGE';
export const XYCHART_LABEL_TOO_SMALL = 'XYCHART_LABEL_TOO_SMALL';

const {
  barPadding,
  pointLabelFontSize,
  dataLabelCharWidth,
  dataLabelMargin,
  dataLabelStart,
  dataLabelStep,
  dataLabelMinSize,
} = XYCHART_METRICS;

/** Lays out an XY chart in px. */
export function layoutXyChart(model: XyChartModel, ctx: XyChartLayoutContext): XyChartLayout {
  const options = xyChartOptions(
    ctx.config[XYCHART_SECTION] as Readonly<Record<string, unknown>> | undefined,
    ctx.warn
  );
  const warn = once(ctx.warn ?? ignoreWarning);
  const family = ctx.theme.value('fontFamily');
  // The label warning goes out once per layout, as the layout's own warnings do (D383).
  const labels = {
    config: ctx.config,
    warn: (w: Warning) => warn(w.code, w.message, []),
    inline: ctx.inline,
  };
  const texts = textMeasure(
    ctx.measurer,
    ctx.inline,
    (text, o) => readLabel(text, o, labels),
    model.markdownStrings
  );
  const orientation = model.orientation ?? options.chartOrientation;
  const horizontal = orientation === 'horizontal';

  // The axes' data: v12's DB values, ranges held finite (D383).
  const x = model.xAxis;
  const xData: AxisData =
    x.kind === 'band'
      ? { kind: 'band', categories: x.categories }
      : { kind: 'linear', domain: [finiteValue(x.min), finiteValue(x.max)] };
  const yData: AxisData = {
    kind: 'linear',
    domain: [finiteValue(model.yAxis.min), finiteValue(model.yAxis.max)],
  };
  const emptyAxes = [
    ...(xData.kind === 'linear' && xData.domain[0] === xData.domain[1] ? [x.ast] : []),
    ...(yData.domain[0] === yData.domain[1] ? [model.yAxis.ast] : []),
  ];
  if (emptyAxes.length > 0)
    warn(
      XYCHART_EMPTY_RANGE,
      'An axis range is empty (min = max): its values are drawn at the axis middle',
      emptyAxes
    );

  // Measure first: the title, both axes' labels and titles (in the axes), the legend names.
  const font = (size: number): FontKey => ({ family, size, weight: NORMAL_WEIGHT });
  const axisOf = (
    data: AxisData,
    title: string,
    ast: AstId | undefined,
    which: 'xAxis' | 'yAxis'
  ) =>
    new Axis({
      data,
      title,
      ...(ast === undefined ? {} : { ast }),
      options: options[which],
      family,
      weight: NORMAL_WEIGHT,
      texts,
    });
  const xAxis = axisOf(xData, x.title, x.ast, 'xAxis');
  const yAxis = axisOf(yData, model.yAxis.title, model.yAxis.ast, 'yAxis');
  // A line's stroke width is the theme's (`xyChartLineWidth`: v12's 2 unless a theme sets it).
  const lineWidth = ctx.theme.number('xyChartLineWidth');
  const legend = new Legend(model, options, font(options.legendFontSize), texts, lineWidth);
  const titleText = model.title ? texts.label(model.title, font(options.titleFontSize)) : undefined;
  const title = new Title(titleText, options);

  const plot = allotSpace(options, horizontal, { title, xAxis, yAxis, legend });
  if (model.plots.some((p) => p.kind === 'bar')) xAxis.padForBars();

  const missing = new Set<AstId>();
  const labelled = buildPlots(model.plots, {
    plot,
    axes: { xAxis, yAxis },
    options,
    horizontal,
    fromZero: spansZero(yData.domain),
    yInverted: yData.domain[0] > yData.domain[1],
    family,
    texts,
    missing,
    lineWidth,
  });
  if (missing.size > 0)
    warn(
      XYCHART_MISSING_VALUE,
      'A plot has fewer values than categories: those points are not drawn',
      [...missing]
    );
  const barPlots = labelled.filter(
    (p): p is XyBarPlotLayout => p.kind === 'bar' && p.bars.length > 0
  );
  if (options.showDataLabel && barPlots.length > 0 && barPlots.every((p) => !p.dataLabels.length))
    warn(
      XYCHART_LABEL_TOO_SMALL,
      'No bar has room for a data label: none are drawn',
      barPlots.map((p) => p.ast)
    );

  const layout: UnboundedLayout = {
    orientation,
    useMaxWidth: options.useMaxWidth,
    width: options.width,
    height: options.height,
    plot,
    xAxis: xAxis.result(),
    yAxis: yAxis.result(),
    plots: labelled,
    ...(legend.result() ?? {}),
    ...(title.result() ?? {}),
  };
  return { ...layout, bounds: boundsOf(layout) };
}

/** A `warn` that passes on the first warning of each code only (D383: one per kind). */
function once(
  sink: (w: Warning) => void
): (code: string, message: string, astIds: readonly (AstId | undefined)[]) => void {
  const seen = new Set<string>();
  return (code, message, astIds) => {
    if (seen.has(code)) return;
    seen.add(code);
    const ids = astIds.filter((id): id is AstId => id !== undefined);
    sink({ code, message, ...(ids.length > 0 ? { astIds: ids } : {}) });
  };
}

/** v12 `ChartTitle`: a row above everything when it fits, centred over the plot. */
class Title {
  private shown = false;
  private readonly box = { x: 0, y: 0, width: 0, height: 0 };
  private titleWidth = 0;
  constructor(
    private readonly text: Measured | undefined,
    private readonly options: XyChartOptions
  ) {}

  calculateSpace(available: Size): Size {
    const t = this.text;
    if (t) {
      const width = Math.max(t.width, available.width);
      const height = t.height + 2 * this.options.titlePadding;
      if (height <= available.height && this.options.showTitle) {
        this.box.width = width;
        this.box.height = height;
        this.titleWidth = t.width;
        this.shown = true;
      }
    }
    return { width: this.box.width, height: this.box.height };
  }

  /** Centred over `[start, end]`, shifted to stay inside the canvas (`chartTitle.ts:64-72`). */
  alignTo(start: number, end: number): void {
    const half = Math.min(this.titleWidth, this.options.width) / 2;
    const center = Math.min(Math.max((start + end) / 2, half), this.options.width - half);
    this.box.x = center - half;
    this.box.width = half * 2;
  }

  result(): { title: XyText } | undefined {
    if (!this.shown || !this.text) return undefined;
    const at = { x: this.box.x + this.box.width / 2, y: this.box.y + this.box.height / 2 };
    return { title: place(this.text, at, 'middle', 'middle') };
  }
}

interface Components {
  readonly title: Title;
  readonly xAxis: Axis;
  readonly yAxis: Axis;
  readonly legend: Legend;
}

/**
 * v12 `calculateVerticalSpace`/`calculateHorizontalSpace` (`orchestrator.ts:61-199`): the plot
 * reserves its share, the title takes a row, the axes take what they need (x bottom and y left,
 * or x left and y top), the legend takes its width, and the plot grows into what is left.
 */
function allotSpace(options: XyChartOptions, horizontal: boolean, c: Components): Rect {
  const { title, xAxis, yAxis, legend } = c;
  let width = options.width;
  let height = options.height;
  let plotWidth = Math.floor((width * options.plotReservedSpacePercent) / 100);
  let plotHeight = Math.floor((height * options.plotReservedSpacePercent) / 100);
  width -= plotWidth;
  height -= plotHeight;
  const titleHeight = title.calculateSpace({ width: options.width, height }).height;
  height -= titleHeight;
  let plotX: number;
  let plotY: number;
  if (horizontal) {
    xAxis.setPosition('left');
    plotX = xAxis.calculateSpace({ width, height }).width;
    width -= plotX;
    yAxis.setPosition('top');
    const yHeight = yAxis.calculateSpace({ width, height }).height;
    height -= yHeight;
    plotY = titleHeight + yHeight;
  } else {
    plotY = titleHeight;
    xAxis.setPosition('bottom');
    height -= xAxis.calculateSpace({ width, height }).height;
    yAxis.setPosition('left');
    plotX = yAxis.calculateSpace({ width, height }).width;
    width -= plotX;
  }
  const legendSize = legend.calculateSpace({ width, height: plotHeight });
  width -= legendSize.width;
  if (width > 0) plotWidth += width;
  if (height > 0) plotHeight += height;
  title.alignTo(plotX, plotX + plotWidth);
  legend.setOrigin(plotX + plotWidth, plotY + Math.max((plotHeight - legendSize.height) / 2, 0));
  if (horizontal) {
    yAxis.setRange([plotX, plotX + plotWidth]);
    yAxis.setOrigin(plotX, titleHeight);
    xAxis.setRange([plotY, plotY + plotHeight]);
    xAxis.setOrigin(0, plotY);
  } else {
    xAxis.setRange([plotX, plotX + plotWidth]);
    xAxis.setOrigin(plotX, plotY + plotHeight);
    yAxis.setRange([plotY, plotY + plotHeight]);
    yAxis.setOrigin(0, plotY);
  }
  return { x: plotX, y: plotY, width: plotWidth, height: plotHeight };
}

interface Axes {
  readonly xAxis: Axis;
  readonly yAxis: Axis;
}

/**
 * v12 `BarPlot` (`plot/barPlot.ts`): bars `0.95 · min(2 · outerPadding, tickDistance)` wide,
 * from the plot's bottom (vertical) or left edge (horizontal) to the value. A bar is held inside
 * the plot box: its value end at the box's edge, and its sides cut there (a plot written before
 * its `x-axis` can sit past a linear range, D386). A missing value draws no bar.
 */
function barPlot(
  plot: XyChartPlot,
  box: Rect,
  { xAxis, yAxis }: Axes,
  horizontal: boolean,
  fromZero: boolean,
  missing: Set<AstId>
): XyBarPlotLayout {
  const size = Math.min(xAxis.outerPadding() * 2, xAxis.tickDistance()) * (1 - barPadding);
  const right = box.x + box.width;
  const bottom = box.y + box.height;
  const axisEdge = horizontal ? box.x : bottom;
  const base = fromZero
    ? clamp(yAxis.scale(0), horizontal ? box.x : box.y, horizontal ? right : bottom)
    : axisEdge;
  const bars: XyBar[] = [];
  plot.data.forEach((d, datum) => {
    if (d.y === undefined) {
      missing.add(plot.ast);
      return;
    }
    const value = finiteValue(d.y);
    const lo = xAxis.scale(d.x) - size / 2;
    if (horizontal) {
      const end = clamp(yAxis.scale(value), box.x, right);
      const [y, height] = within(lo, size, box.y, bottom);
      bars.push({ datum, value, x: Math.min(base, end), y, width: Math.abs(end - base), height });
    } else {
      const end = clamp(yAxis.scale(value), box.y, bottom);
      const [x, width] = within(lo, size, box.x, right);
      bars.push({ datum, value, x, y: Math.min(base, end), width, height: Math.abs(base - end) });
    }
  });
  const whiskers = errorBars(plot, {
    box,
    horizontal,
    band: size,
    along: (x) => xAxis.scale(x),
    across: (y) => yAxis.scale(y),
    domain: yAxis.domain(),
  });
  return {
    kind: 'bar',
    index: plot.index,
    ast: plot.ast,
    bars,
    dataLabels: [],
    ...(whiskers.length > 0 ? { errorBars: whiskers, errorBarsAst: plot.errorBarsAst } : {}),
  };
}

/**
 * The span `[start, start + size]` cut to `[lo, hi]`, as `[start, size]`: as given (bit for
 * bit, so v12's data-label fit sees the same sizes) when it is inside.
 */
function within(start: number, size: number, lo: number, hi: number): [number, number] {
  if (start >= lo && start + size <= hi) return [start, size];
  const a = clamp(start, lo, hi);
  return [a, clamp(start + size, lo, hi) - a];
}

interface BuiltLinePlot {
  readonly plot: XyLinePlotLayout;
  readonly obstacles: readonly LineObstacle[];
  readonly pendingLabels: readonly PendingPointLabel[];
}

/** Whether `p` lies in the closed box `s`. */
const inSides = (p: Point, s: Sides): boolean =>
  p.x >= s.x0 && p.x <= s.x1 && p.y >= s.y0 && p.y <= s.y1;

/** Whether both ends lie strictly on the same outside of `s`. */
const triviallyOut = (a: Point, b: Point, s: Sides): boolean =>
  (a.x < s.x0 && b.x < s.x0) ||
  (a.x > s.x1 && b.x > s.x1) ||
  (a.y < s.y0 && b.y < s.y0) ||
  (a.y > s.y1 && b.y > s.y1);

/**
 * Other-axis value where segment `(p0, p1) -> (q0, q1)` crosses `edge` on the clipped axis.
 * Interpolates from whichever end is closer to `edge` and halves deltas to avoid float64
 * cancellation and overflow for extreme out-of-range coordinates (up to `valueLimit`).
 */
function crossAxis(p0: number, p1: number, q0: number, q1: number, edge: number): number {
  if (p1 === q1 || p0 === q0) return p1;
  const fromQ = Math.abs(edge - q0) < Math.abs(edge - p0);
  const t = fromQ
    ? (edge / 2 - q0 / 2) / (p0 / 2 - q0 / 2)
    : (edge / 2 - p0 / 2) / (q0 / 2 - p0 / 2);
  const v = fromQ ? q1 + (p1 - q1) * t : p1 + (q1 - p1) * t;
  return clamp(v, p1, q1);
}

/** Moves `p` onto the x-boundary of `s` it violates, along `p -> q`. */
function clipX(p: Point, q: Point, s: Sides): Point {
  if (p.x < s.x0) return { x: s.x0, y: crossAxis(p.x, p.y, q.x, q.y, s.x0) };
  if (p.x > s.x1) return { x: s.x1, y: crossAxis(p.x, p.y, q.x, q.y, s.x1) };
  return p;
}

/** Moves `p` onto the y-boundary of `s` it violates, along `p -> q`. */
function clipY(p: Point, q: Point, s: Sides): Point {
  if (p.y < s.y0) return { x: crossAxis(p.y, p.x, q.y, q.x, s.y0), y: s.y0 };
  if (p.y > s.y1) return { x: crossAxis(p.y, p.x, q.y, q.x, s.y1), y: s.y1 };
  return p;
}

/** Clips `p` into `s` along `p -> q`, or returns `undefined` when the segment misses `s`. */
function clipEnd(p: Point, q: Point, s: Sides): Point | undefined {
  const xClipped = clipX(p, q, s);
  if (triviallyOut(xClipped, q, s)) return undefined;
  const yClipped = clipY(xClipped, q, s);
  if (triviallyOut(yClipped, q, s)) return undefined;
  return yClipped;
}

/** Clips one segment `a -> b` to `sides`, returning its endpoints and continuity flags. */
function clipEdge(
  a: Point,
  b: Point,
  sides: Sides
): { start: Point; end: Point; joined: boolean; open: boolean } | undefined {
  if (inSides(a, sides) && inSides(b, sides)) return { start: a, end: b, joined: true, open: true };
  if (triviallyOut(a, b, sides)) return undefined;
  const start = clipEnd(a, b, sides);
  if (!start) return undefined;
  const end = clipEnd(b, a, sides);
  if (!end) return undefined;
  if (start.x === end.x && start.y === end.y) return undefined;
  return { start, end, joined: start === a, open: end === b };
}

/** Clips one contiguous run of defined line points to `sides`. */
function clipRun(run: readonly Point[], sides: Sides, out: Point[][]): void {
  if (run.length === 1) {
    if (inSides(run[0]!, sides)) out.push([run[0]!]);
    return;
  }
  let current: Point[] | undefined;
  for (let i = 0; i + 1 < run.length; i++) {
    const edge = clipEdge(run[i]!, run[i + 1]!, sides);
    if (!edge) {
      current = undefined;
      continue;
    }
    if (edge.joined && current) current.push(edge.end);
    else {
      current = [edge.start, edge.end];
      out.push(current);
    }
    if (!edge.open) current = undefined;
  }
}

/** Splits `all` at missing-value gaps and clips each contiguous run to `sides`. */
function clipLine(all: readonly (Point | undefined)[], sides: Sides): Point[][] {
  const out: Point[][] = [];
  let run: Point[] = [];
  for (const p of all) {
    if (p) run.push(p);
    else if (run.length > 0) {
      clipRun(run, sides, out);
      run = [];
    }
  }
  if (run.length > 0) clipRun(run, sides, out);
  return out;
}

/**
 * v12 `LinePlot` (`plot/linePlot.ts`): d3 `line()` through the points, clipped to the plot box
 * (D935, #9283) so out-of-range values keep the canvas size and do not draw over the title or axes.
 */
function linePlot(
  plot: XyChartPlot,
  box: Rect,
  { xAxis, yAxis }: Axes,
  horizontal: boolean,
  labels: { readonly font: FontKey; readonly texts: TextMeasure; readonly lineWidth: number },
  missing: Set<AstId>
): BuiltLinePlot {
  const sides: Sides = { x0: box.x, y0: box.y, x1: box.x + box.width, y1: box.y + box.height };
  const all: (XyLinePoint | undefined)[] = plot.data.map((d, datum) => {
    if (d.y === undefined) {
      missing.add(plot.ast);
      return undefined;
    }
    const along = xAxis.scale(d.x);
    const across = yAxis.scale(finiteValue(d.y));
    return horizontal ? { datum, x: across, y: along } : { datum, x: along, y: across };
  });
  const points = all.filter((p): p is XyLinePoint => p !== undefined);
  const runs = clipLine(all, sides);
  const pendingLabels: PendingPointLabel[] = [];
  for (const point of points) {
    if (!inSides(point, sides)) continue;
    const text = plot.pointLabels?.[point.datum];
    if (!text) continue;
    pendingLabels.push({ point, measured: labels.texts.label(text, labels.font) });
  }
  const whiskers = errorBars(plot, {
    box,
    horizontal,
    band: xAxis.tickDistance(),
    along: (x) => xAxis.scale(x),
    across: (y) => yAxis.scale(y),
    domain: yAxis.domain(),
  });
  return {
    plot: {
      kind: 'line',
      index: plot.index,
      ast: plot.ast,
      points,
      runs,
      path: runs.map(linePath).join(''),
      strokeWidth: labels.lineWidth,
      pointLabels: [],
      ...(whiskers.length > 0 ? { errorBars: whiskers, errorBarsAst: plot.errorBarsAst } : {}),
    },
    obstacles: lineObstacles(runs, labels.lineWidth),
    pendingLabels,
  };
}

interface BuildPlotsContext {
  readonly plot: Rect;
  readonly axes: Axes;
  readonly options: XyChartOptions;
  readonly horizontal: boolean;
  readonly fromZero: boolean;
  readonly yInverted: boolean;
  readonly family: string;
  readonly texts: TextMeasure;
  readonly missing: Set<AstId>;
  /** A line's stroke width: the theme's `xyChartLineWidth`. */
  readonly lineWidth: number;
}

/** Builds bar and line plots, then attaches bar data labels and line point labels (D748, D857). */
function buildPlots(plots: readonly XyChartPlot[], ctx: BuildPlotsContext): XyPlotLayout[] {
  const { plot, axes, options, horizontal, fromZero, yInverted, family, texts, missing } = ctx;
  const pointLabels = {
    font: { family, size: pointLabelFontSize, weight: NORMAL_WEIGHT },
    texts,
    lineWidth: ctx.lineWidth,
  };
  const lines: LineObstacle[] = [];
  const pendingPoints = new Map<number, readonly PendingPointLabel[]>();
  const initialPointBoxes: Rect[] = [];
  const rawPlots: XyPlotLayout[] = plots.map((p, index) => {
    if (p.kind === 'bar') return barPlot(p, plot, axes, horizontal, fromZero, missing);
    const built = linePlot(p, plot, axes, horizontal, pointLabels, missing);
    lines.push(...built.obstacles);
    if (built.pendingLabels.length > 0) {
      pendingPoints.set(index, built.pendingLabels);
      for (const pl of built.pendingLabels)
        initialPointBoxes.push(defaultPointLabel(pl.point, pl.measured, horizontal).box);
    }
    return built.plot;
  });
  const withBars = options.showDataLabel
    ? withDataLabels(rawPlots, {
        options,
        horizontal,
        fromZero,
        yInverted,
        plot,
        lines,
        initialPointBoxes,
        family,
        texts,
      })
    : rawPlots;
  return pendingPoints.size > 0
    ? withPointLabels(withBars, {
        pendingPoints,
        initialPointBoxes,
        lines,
        plot,
        options,
        horizontal,
      })
    : withBars;
}

interface PointLabelContext {
  readonly pendingPoints: ReadonlyMap<number, readonly PendingPointLabel[]>;
  readonly initialPointBoxes: readonly Rect[];
  readonly lines: readonly LineObstacle[];
  readonly plot: Rect;
  readonly options: XyChartOptions;
  readonly horizontal: boolean;
}

/** Attaches line point labels: v12 defaults alone, or collision-resolved when bar data labels exist. */
function withPointLabels(plots: readonly XyPlotLayout[], ctx: PointLabelContext): XyPlotLayout[] {
  const { pendingPoints, initialPointBoxes, lines, plot, options, horizontal } = ctx;
  const barLabelBoxes: Rect[] = plots.flatMap((p) =>
    p.kind === 'bar' ? p.dataLabels.map((t) => t.box) : []
  );
  if (barLabelBoxes.length === 0) {
    return plots.map((p, i) => {
      const pending = pendingPoints.get(i);
      if (p.kind !== 'line' || !pending) return p;
      return {
        ...p,
        pointLabels: pending.map((pl) => defaultPointLabel(pl.point, pl.measured, horizontal)),
      };
    });
  }
  const index = new CollisionIndex(
    plot,
    horizontal,
    lines,
    barLabelBoxes.length + initialPointBoxes.length
  );
  for (const box of barLabelBoxes) index.addBox(box);
  const canvas: Rect = { x: 0, y: 0, width: options.width, height: options.height };
  return plots.map((p, i) => {
    const pending = pendingPoints.get(i);
    if (p.kind !== 'line' || !pending) return p;
    return {
      ...p,
      pointLabels: resolvePointLabels({ pending, horizontal, plot, canvas, index }),
    };
  });
}

/** A bar's data label text, its fitted inside size (over 0), and its cross-axis thickness limit. */
interface Fitted {
  readonly bar: XyBar;
  readonly text: string;
  readonly size: number;
  readonly crossSize: number;
}

/**
 * v12's data labels (`xychartRenderer.ts:102-226`), each bar plot with its own values (D382):
 * every bar with an area may get one; each tries font sizes down from a start until its text
 * fits by the 0.7 character-width approximation. A bar whose fitted size is under 1 px has no
 * room and gets no label; the others, in every bar plot of the chart, all take the smallest of
 * their sizes (D611, D748; #537: v12 took the smallest over every bar of a plot and wrote a size
 * of 0 or less). None when no bar has room (`XYCHART_LABEL_TOO_SMALL`).
 */
interface DataLabelContext {
  readonly options: XyChartOptions;
  readonly horizontal: boolean;
  readonly fromZero: boolean;
  readonly yInverted: boolean;
  readonly plot: Rect;
  readonly lines: readonly LineObstacle[];
  readonly initialPointBoxes: readonly Rect[];
  readonly family: string;
  readonly texts: TextMeasure;
}

function withDataLabels(plots: readonly XyPlotLayout[], ctx: DataLabelContext): XyPlotLayout[] {
  const {
    options,
    horizontal,
    fromZero,
    yInverted,
    plot,
    lines,
    initialPointBoxes,
    family,
    texts,
  } = ctx;
  const fitted = plots.map((p) => (p.kind === 'bar' ? fittedLabels(p, horizontal) : []));
  const allFitted = fitted.flat();
  if (allFitted.length === 0) return [...plots];
  const nonStubs = allFitted.filter(
    (item) => item.size >= dataLabelMinSize || item.crossSize < dataLabelMinSize
  );
  const pool = nonStubs.length > 0 ? nonStubs : allFitted;
  const raw = pool.reduce((min, item) => Math.min(min, item.size), Infinity);
  const cap = Math.max(1, Math.floor(options.yAxis.labelFontSize));
  const size = Math.min(raw, cap);
  const font: FontKey = { family, size, weight: NORMAL_WEIGHT };
  const preferOutside = options.showDataLabelOutsideBar;
  const index = new CollisionIndex(
    plot,
    horizontal,
    lines,
    allFitted.length + initialPointBoxes.length
  );
  for (const box of initialPointBoxes) index.addBox(box);
  return plots.map((p, i) => {
    const items = fitted[i]!;
    if (p.kind !== 'bar' || items.length === 0) return p;
    const later = plots.slice(i + 1).flatMap((q) => (q.kind === 'bar' ? q.bars : []));
    let laterBars: ObstacleGrid<Rect> | undefined;
    if (later.length > 0) {
      laterBars = new ObstacleGrid<Rect>(plot, horizontal, later.length);
      for (const b of later) laterBars.add(b, b);
    }
    const dataLabels = items.map(({ bar, text, size: itemSize }) => {
      const measured = texts.plain(text, font);
      const placed = placeBarDataLabel({
        measured,
        bar,
        horizontal,
        tipReversed: fromZero && (yInverted ? bar.value > 0 : bar.value < 0),
        preferOutside,
        forceOutside: !preferOutside && itemSize < size,
        plot,
        index,
        laterBars,
      });
      index.addBox(placed.box);
      return placed;
    });
    return preferOutside ? { ...p, dataLabels, dataLabelsOutside: true } : { ...p, dataLabels };
  });
}

/** The bars of one plot that have room for their data label, each with its fitted size. */
function fittedLabels(layout: XyBarPlotLayout, horizontal: boolean): Fitted[] {
  const char = dataLabelCharWidth;
  const margin = dataLabelMargin;
  return layout.bars
    .filter((b) => b.width > 0 && b.height > 0)
    .map((bar) => {
      const text = String(bar.value);
      const n = text.length;
      const crossStart = horizontal ? bar.height * dataLabelStart : bar.width / (n * char);
      const fitted = horizontal
        ? fit(crossStart, (f) => f * n * char <= bar.width - margin)
        : fit(crossStart, (f) => {
            const w = f * n * char;
            const center = bar.x + bar.width / 2;
            const across = center - w / 2 >= bar.x && center + w / 2 <= bar.x + bar.width;
            return across && bar.y + margin + f <= bar.y + bar.height;
          });
      return { bar, text, size: Math.floor(fitted), crossSize: Math.floor(crossStart) };
    })
    .filter((item) => item.size > 0);
}

/**
 * v12's `while (!fits(f) && f > 0) f -= 1` from `start`, with the steps that cannot fit skipped:
 * `fits` holds for every size at or under some bound, so start a step above where it can.
 */
function fit(start: number, fits: (f: number) => boolean): number {
  let f = start;
  // Jump close to the bound by halving the distance, then step as v12 did.
  let skip = Math.floor(f / 2);
  while (skip >= dataLabelStep) {
    if (!fits(f - skip)) f -= skip;
    skip = Math.floor(skip / 2);
  }
  // A size past 2^53 does not move by a step; v12 looped for ever there.
  while (!fits(f) && f > 0 && f - dataLabelStep !== f) f -= dataLabelStep;
  return f;
}

/** The canvas grown to cover everything drawn, strokes included (D224). */
function boundsOf(l: UnboundedLayout): Rect {
  const box = new RectUnion();
  box.add({ x: 0, y: 0, width: l.width, height: l.height });
  visitDrawn(l, {
    box: (r) => box.add(r),
    dot: (p, w) => box.add({ x: p.x - w / 2, y: p.y - w / 2, width: w, height: w }),
  });
  return box.rect();
}
