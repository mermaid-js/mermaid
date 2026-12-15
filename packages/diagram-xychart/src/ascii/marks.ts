import type { ChartGrid, ChartLabel } from '@mermaid-js/shared/ascii/chart';
import type { XyChartDatum, XyChartPlot } from '../model.ts';
import { finiteValue } from '../layout/walk.ts';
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

function point(axes: Axes, datum: XyChartDatum, value: number): Point {
  const x = axes.x.at(datum.x);
  const y = axes.y.at(value);
  return axes.horizontal ? { x: y, y: x } : { x, y };
}

function segment(a: Point, b: Point, draw: (p: Point) => void): void {
  const steps = Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));
  for (let i = 1; i < steps; i++)
    draw({
      x: Math.round(a.x + ((b.x - a.x) * i) / steps),
      y: Math.round(a.y + ((b.y - a.y) * i) / steps),
    });
}

export function plotMarks(axes: Axes, series: readonly Series[], stroke: string): Marks {
  const marks: Marks = new Map();
  for (const s of series) {
    let previous: Point | undefined;
    let last = '';
    for (const datum of s.plot.data) {
      if (datum.y === undefined) {
        previous = undefined;
        continue;
      }
      const value = finiteValue(datum.y);
      const p = point(axes, datum, value);
      const coord = `(${datum.x}, ${value})`;
      const desc = `${s.name} ${coord}`;
      if (s.plot.kind === 'bar') {
        const base = axes.horizontal ? { ...p, x: axes.baseline } : { ...p, y: axes.baseline };
        add(marks, base, s.glyph, s, desc);
        segment(base, p, (cell) => add(marks, cell, s.glyph, s, desc));
      } else if (previous) {
        const range = `${s.name} ${last} to ${coord}`;
        segment(previous, p, (cell) => add(marks, cell, stroke, s, range));
      }
      add(marks, p, s.glyph, s, desc);
      previous = p;
      last = coord;
    }
  }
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
