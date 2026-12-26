/**
 * The model's axes and plots, built statement by statement as v12's DB built them
 * (`xychartDb.ts`): the same setters, in the same order, with the same order-dependent rules
 * (see `model.ts`). The parser calls it for each statement; the ported v12 DB spec drives it
 * directly. One builder per parse.
 */
import type { AstId } from '@mermaid-js/core/parser-kit';
import type {
  XyChartBandAxis,
  XyChartDatum,
  XyChartInterval,
  XyChartLinearAxis,
  XyChartPlot,
  XyChartPlotKind,
  XyChartXAxis,
  XyChartYAxis,
} from '../model.ts';

/** One value of a plot statement, as the grammar read it. */
export interface XyChartPointInput {
  readonly value: number;
  /** The point label, untrimmed; `''` for none. */
  readonly label: string;
}

/** One `errorbar:` entry: a margin either side of the value, or absolute bounds. */
export type XyChartErrorInput =
  | { readonly margin: number }
  | { readonly lower: number; readonly upper: number };

export type Mutable<T> = { -readonly [K in keyof T]: T[K] };

/** The AST id of the plot at `index` (from 0) in statement order: `plot:<index + 1>`. */
export const plotId = (index: number): AstId => `plot:${index + 1}`;

type XAxisData = XyChartBandAxis | XyChartLinearAxis;

/** Whether two x axes place the same x values alike (titles aside). */
function sameData(a: XAxisData, b: XAxisData): boolean {
  if (a.kind === 'linear') return b.kind === 'linear' && a.min === b.min && a.max === b.max;
  if (b.kind === 'linear' || a.categories.length !== b.categories.length) return false;
  return a.categories.every((c, i) => c === b.categories[i]);
}

/** A bound held this far from 0 keeps the sums of two finite. */
const LIMIT = 1e300;
const held = (v: number): number => Math.max(-LIMIT, Math.min(LIMIT, v));

/** `item` around `value`, or what is wrong with it. */
function interval(written: number, item: XyChartErrorInput): XyChartInterval | string {
  // Held finite first: a 400-digit value less a 400-digit margin would be NaN.
  const value = held(written);
  if ('margin' in item) {
    if (item.margin < 0) return `is a negative margin (${item.margin})`;
    const margin = held(item.margin);
    return { lower: value - margin, upper: value + margin };
  }
  if (![written, item.lower, item.upper].every(Number.isFinite))
    return 'has a number too large to compare';
  const lower = held(item.lower);
  const upper = held(item.upper);
  if (item.lower > item.upper)
    return `has lower bound ${item.lower} above upper bound ${item.upper}`;
  if (written < item.lower || written > item.upper)
    return `${item.lower} --> ${item.upper} does not contain the value ${written}`;
  return { lower, upper };
}

export class XyChartBuilder {
  private x: XAxisData = { kind: 'band', title: '', categories: [] };
  private y: Mutable<XyChartLinearAxis> = {
    kind: 'linear',
    title: '',
    min: Infinity,
    max: -Infinity,
  };
  /** v12's `hasSetXAxis`: categories or a range were given, or inferred from the first plot. */
  private hasX = false;
  /** v12's `hasSetYAxis`: a range was given. */
  private hasY = false;
  /** The x axis data each plot was read against, by plot index. */
  private readonly seen: XAxisData[] = [];
  readonly plots: XyChartPlot[] = [];

  setXAxisTitle(text: string): void {
    this.x = { ...this.x, title: text.trim() };
  }

  setXAxisRange(min: number, max: number): void {
    this.x = { kind: 'linear', title: this.x.title, min, max };
    this.hasX = true;
  }

  setXAxisBand(categories: readonly string[]): void {
    this.x = { kind: 'band', title: this.x.title, categories: categories.map((c) => c.trim()) };
    this.hasX = true;
  }

  setYAxisTitle(text: string): void {
    this.y.title = text.trim();
  }

  setYAxisRange(min: number, max: number): void {
    this.y = { kind: 'linear', title: this.y.title, min, max };
    this.hasY = true;
  }

  /** A `bar` or `line` statement. Bar point labels are read and dropped, as in v12. */
  addPlot(kind: XyChartPlotKind, name: string, points: readonly XyChartPointInput[]): XyChartPlot {
    const values = points.map((p) => p.value);
    const index = this.plots.length;
    const plot: Mutable<XyChartPlot> = {
      ast: plotId(index),
      kind,
      name: name.trim(),
      index,
      values,
      data: this.transform(values),
    };
    if (kind === 'line') {
      const labels = points.map((p) => (p.label ? p.label.trim() : ''));
      if (labels.some((l) => l !== '')) plot.pointLabels = labels;
    }
    this.seen.push(this.x);
    this.plots.push(plot);
    return plot;
  }

  /**
   * An `errorbar:` statement, for the last plot. Returns why it cannot be applied, naming the
   * plot and the entry, or `undefined` once applied. Entries match the values as written; a
   * band axis that cuts values cuts their bars with them.
   */
  addErrorBars(items: readonly XyChartErrorInput[], ast: AstId): string | undefined {
    const plot = this.plots[this.plots.length - 1] as Mutable<XyChartPlot> | undefined;
    if (!plot) return '`errorbar:` needs a `bar` or `line` before it';
    const who = plot.name
      ? `${plot.kind} plot '${plot.name}'`
      : `${plot.kind} plot ${plot.index + 1}`;
    if (plot.errorBars) return `${who} already has an \`errorbar:\``;
    if (items.length !== plot.values.length)
      return `\`errorbar:\` needs one entry per value of ${who}: it has ${items.length}, the plot ${plot.values.length}`;
    const bars: XyChartInterval[] = [];
    for (const [i, item] of items.entries()) {
      const bar = interval(plot.values[i] as number, item);
      if (typeof bar === 'string') return `\`errorbar:\` entry ${i + 1} for ${who} ${bar}`;
      bars.push(bar);
    }
    plot.errorBars = bars;
    plot.errorBarsAst = ast;
    const shown = bars.slice(0, plot.data.length);
    if (!this.hasY) this.widenY(shown.flatMap((b) => [b.lower, b.upper]));
    return undefined;
  }

  /**
   * The indexes of the plots read against x axis data the final x axis does not have (D386): an
   * `x-axis` with other categories or another range came after them, so their x values are not
   * the final axis's. A title alone changes nothing; equal data repeated is no change.
   */
  plotsOffAxis(): number[] {
    const out: number[] = [];
    const verdict = new Map<XAxisData, boolean>();
    this.seen.forEach((axis, i) => {
      let differs = verdict.get(axis);
      if (differs === undefined) verdict.set(axis, (differs = !sameData(axis, this.x)));
      if (differs) out.push(i);
    });
    return out;
  }

  xAxis(ast: AstId | undefined): XyChartXAxis {
    return ast === undefined ? { ...this.x } : { ...this.x, ast };
  }

  yAxis(ast: AstId | undefined): XyChartYAxis {
    const empty = this.y.min > this.y.max && !this.hasY;
    const axis: Mutable<XyChartYAxis> = {
      ...this.y,
      ...(empty ? { min: 0, max: 0 } : {}),
      explicit: this.hasY,
    };
    if (ast !== undefined) axis.ast = ast;
    return axis;
  }

  /** v12's `transformDataWithoutCategory`. */
  private transform(values: readonly number[]): XyChartDatum[] {
    if (values.length === 0) return [];
    if (!this.hasX) {
      const prev = this.x.kind === 'linear' ? this.x : { min: Infinity, max: -Infinity };
      this.setXAxisRange(Math.min(prev.min, 1), Math.max(prev.max, values.length));
    }
    const x = this.x;
    const data =
      x.kind === 'band' && values.length > x.categories.length
        ? values.slice(0, x.categories.length)
        : values;
    if (!this.hasY) this.widenY(data);
    if (x.kind === 'band') {
      return x.categories.map((c, i): XyChartDatum => {
        const y = data[i];
        return y === undefined ? { x: c } : { x: c, y };
      });
    }
    const { min, max } = x;
    if (data.length === 1) return [{ x: `${min}`, y: data[0] as number }];
    const step = (max - min) / (data.length - 1);
    return data.map((y, i) => ({ x: `${min + i * step}`, y }));
  }

  /** v12's `setYAxisRangeFromPlotData` (a loop: `Math.min(...data)` overflows on long plots). */
  private widenY(data: readonly number[]): void {
    let min = this.y.min;
    let max = this.y.max;
    for (const v of data) {
      min = Math.min(min, v);
      max = Math.max(max, v);
    }
    this.y.min = min;
    this.y.max = max;
  }
}
