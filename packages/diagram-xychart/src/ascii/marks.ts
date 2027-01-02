import type { ChartGrid, ChartLabel } from '@mermaid-js/shared/ascii/chart';
import type { XyChartDatum, XyChartPlot } from '../model.ts';
import { finiteValue } from '../layout/walk.ts';
import { clipEdge, inSides } from '../layout/layout.ts';
import type { Axes } from './axes.ts';

export interface Series {
  readonly plot: XyChartPlot;
  readonly name: string;
  readonly label: ChartLabel;
  readonly labels: readonly { category: ChartLabel; label: ChartLabel }[];
  readonly glyph: string;
  readonly color?: string | undefined;
}

export interface Mark {
  readonly x: number;
  readonly y: number;
  readonly glyph: string;
  readonly series: Series;
  readonly descriptions: Set<string>;
}

export type Marks = Map<string, Mark>;
interface Point {
  x: number;
  y: number;
}

function add(marks: Marks, p: Point, glyph: string, series: Series, description: string): void {
  const key = `${p.x},${p.y}`;
  const prior = marks.get(key);
  if (prior) prior.descriptions.add(description);
  else marks.set(key, { ...p, glyph, series, descriptions: new Set([description]) });
}

function point(axes: Axes, datum: XyChartDatum, value: number, bar: boolean): Point {
  const x = bar ? axes.x.at(datum.x) : axes.x.raw(datum.x);
  // Preserve boundary markers for overflow values normalized by finiteValue.
  const y = bar || value !== datum.y ? axes.y.at(value) : axes.y.raw(value);
  return axes.horizontal ? { x: y, y: x } : { x, y };
}

const cellOf = (p: Point, axes: Axes): Point => ({
  x: Math.max(0, Math.min(axes.h.cells - 1, Math.round(p.x))),
  y: Math.max(0, Math.min(axes.v.cells - 1, Math.round(p.y))),
});

function segment(a: Point, b: Point, draw: (p: Point) => void): void {
  const steps = Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));
  for (let i = 1; i < steps; i++)
    draw({
      x: Math.round(a.x + ((b.x - a.x) * i) / steps),
      y: Math.round(a.y + ((b.y - a.y) * i) / steps),
    });
}

// The layout's plot box extends beyond the first and last tick by the outer padding.
const plotSides = (axes: Axes) => ({
  x0: -axes.h.padding,
  y0: -axes.v.padding,
  x1: axes.h.cells - 1 + axes.h.padding,
  y1: axes.v.cells - 1 + axes.v.padding,
});

export function visiblePoint(axes: Axes, datum: XyChartDatum): boolean {
  return (
    datum.y !== undefined &&
    inSides(point(axes, datum, finiteValue(datum.y), false), plotSides(axes))
  );
}

function drawLine(axes: Axes, a: Point, b: Point, draw: (cell: Point) => void): void {
  const edge = clipEdge(a, b, plotSides(axes));
  if (!edge) return;
  const start = cellOf(edge.start, axes);
  const end = cellOf(edge.end, axes);
  if (!edge.joined) draw(start);
  segment(start, end, draw);
  if (!edge.open) draw(end);
}

function plotSeries(marks: Marks, axes: Axes, s: Series, stroke: string): void {
  const sides = plotSides(axes);
  let previous: Point | undefined;
  let last = '';
  for (const datum of s.plot.data) {
    if (datum.y === undefined) {
      previous = undefined;
      continue;
    }
    const value = finiteValue(datum.y);
    const p = point(axes, datum, value, s.plot.kind === 'bar');
    const coord = `(${datum.x}, ${value})`;
    const desc = `${s.name} ${coord}`;
    if (s.plot.kind === 'bar') {
      const base = axes.horizontal ? { ...p, x: axes.baseline } : { ...p, y: axes.baseline };
      add(marks, base, s.glyph, s, desc);
      segment(base, p, (cell) => add(marks, cell, s.glyph, s, desc));
    } else if (previous) {
      const range = `${s.name} ${last} to ${coord}`;
      drawLine(axes, previous, p, (cell) => add(marks, cell, stroke, s, range));
    }
    if (inSides(p, sides)) add(marks, cellOf(p, axes), s.glyph, s, desc);
    previous = p;
    last = coord;
  }
}

export function plotMarks(axes: Axes, series: readonly Series[], stroke: string): Marks {
  const marks: Marks = new Map();
  for (const s of series) plotSeries(marks, axes, s, stroke);
  return marks;
}

export function drawMarks(
  grid: ChartGrid,
  marks: Marks,
  x: number,
  y: number,
  collision: string
): string[] {
  const keys: string[] = [];
  for (const m of marks.values()) {
    if (m.descriptions.size > 1) {
      grid.write(x + m.x, y + m.y, collision, 'series');
      keys.push(`${collision} [${m.x + 1},${m.y + 1}]  ${[...m.descriptions].join(' / ')}`);
    } else {
      const color = m.series.color;
      grid.write(
        x + m.x,
        y + m.y,
        m.glyph,
        'series',
        m.series.plot.index,
        color ? { foreground: color } : undefined
      );
    }
  }
  return keys;
}
