import { cellWidth, type GlyphSet } from '@mermaid-js/core/ascii';
import { chartLabel, type ChartLabel, type ChartGrid } from '@mermaid-js/shared/ascii/chart';
import type { XyAxisLayout, XyChartLayout, XyText } from '../layout/types.ts';
import { spansZero } from '../layout/walk.ts';
import { bandScale, linearScale } from '../layout/scale.ts';

export const labelOf = (text: XyText | undefined, fallback = ''): ChartLabel =>
  chartLabel(text?.label, text?.text ?? fallback);
export interface TickKey {
  prefix: string;
  value: ChartLabel;
}
export interface Axis {
  cells: number;
  padding: number;
  raw(value: string | number): number;
  at(value: string | number): number;
  ticks: { at: number; label: ChartLabel }[];
  title: ChartLabel;
}

function axis(input: XyAxisLayout, cells: number): Axis {
  const range = [0, cells - 1] as const;
  const scale = input.domain ? linearScale(input.domain, range) : undefined;
  const band = bandScale(input.categories ?? [], range);
  const raw = (value: string | number): number =>
    scale ? scale(Number(value)) : (band(String(value)) ?? 0);
  const at = (value: string | number): number => {
    const n = raw(value);
    return Number.isFinite(n) ? Math.min(cells - 1, Math.max(0, Math.round(n))) : 0;
  };
  const span = input.range[1] - input.range[0];
  return {
    cells,
    padding: span > 0 ? (input.outerPadding / span) * (cells - 1) : 0,
    raw,
    at,
    title: labelOf(input.title),
    ticks: input.ticks
      .filter((t) => t.label)
      .map((t) => ({ at: at(t.value), label: labelOf(t.label) })),
  };
}

export interface Axes {
  readonly h: Axis;
  readonly v: Axis;
  readonly x: Axis;
  readonly y: Axis;
  readonly horizontal: boolean;
  readonly baseline: number;
  readonly margin: number;
}

export function axesFor(layout: XyChartLayout, width?: number): Axes {
  const horizontal = layout.orientation === 'horizontal';
  const down = horizontal ? layout.xAxis : layout.yAxis;
  const across = horizontal ? layout.yAxis : layout.xAxis;
  const margin =
    down.ticks.reduce((max, t) => Math.max(max, cellWidth(labelOf(t.label).text)), 0) + 2;
  const columns = Math.max(3, Math.min(60, width === undefined ? 32 : width - margin - 2));
  const rows = Math.max(3, Math.min(20, down.ticks.length || 9));
  const v = axis(down, rows);
  const h = axis(across, columns);
  const y = horizontal ? h : v;
  const edge = horizontal ? 0 : y.cells - 1;
  const baseline = spansZero(layout.yAxis.domain) ? y.at(0) : edge;
  return { h, v, horizontal, x: horizontal ? v : h, y, baseline, margin };
}

export function drawAxes(grid: ChartGrid, axes: Axes, top: number, glyph: GlyphSet): TickKey[] {
  const { h, v, margin } = axes;
  const detail: TickKey[] = [];
  if (v.title.text) grid.write(0, top, v.title, 'axis');
  const y = top + (v.title.text ? 1 : 0);
  for (let r = 0; r < v.cells; r++) grid.write(margin - 1, y + r, glyph.solid.v, 'axis');
  const bottom = y + v.cells;
  grid.write(margin - 1, bottom, glyph.solid.bl + glyph.solid.h.repeat(h.cells), 'axis');
  const vRows = new Set<number>();
  for (const tick of v.ticks) {
    if (vRows.has(tick.at)) detail.push({ prefix: `row ${tick.at + 1}  `, value: tick.label });
    else grid.write(0, y + tick.at, tick.label, 'axis');
    vRows.add(tick.at);
  }
  let end = -1;
  for (const tick of [...h.ticks].sort((a, b) => a.at - b.at)) {
    if (tick.at < end) detail.push({ prefix: `column ${tick.at + 1}  `, value: tick.label });
    else {
      grid.write(margin + tick.at, bottom + 1, tick.label, 'axis');
      end = tick.at + cellWidth(tick.label.text) + 1;
    }
  }
  if (h.title.text) grid.write(margin, bottom + 2, h.title, 'axis');
  return detail;
}
