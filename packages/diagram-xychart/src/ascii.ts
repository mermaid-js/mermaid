import type { TextRenderContext } from '@mermaid-js/core';
import { asciiOptions } from '@mermaid-js/core/ascii';
import { asciiDropped, glyphSetOf } from '@mermaid-js/shared/ascii';
import { ChartGrid } from '@mermaid-js/shared/ascii/chart';
import { axesFor, drawAxes, labelOf } from './ascii/axes.ts';
import { drawMarks, plotMarks, type Series } from './ascii/marks.ts';
import type { XyChartLayout } from './layout/types.ts';
import type { XyChartModel } from './model.ts';

function paletteOf(ctx: TextRenderContext): readonly string[] {
  const vars = ctx.config.themeVariables as Record<string, unknown> | undefined;
  const nested = vars?.xyChart as Record<string, unknown> | undefined;
  if (!vars?.xyChartPlotColorPalette && !nested?.plotColorPalette) return [];
  return ctx.theme.palette('xyChartPlotColorPalette');
}

function plotSeries(
  model: XyChartModel,
  layout: XyChartLayout,
  unicode: boolean,
  colors: readonly string[]
): Series[] {
  const palettes = { bar: unicode ? '█▓▒▤' : '#%&=', line: unicode ? '●◆▲■' : 'o*^@' };
  const counts = { bar: 0, line: 0 };
  const seen = new Set<string>();
  const repeated = new Set<string>();
  for (const p of model.plots) {
    if (p.name && seen.has(p.name)) repeated.add(p.name);
    seen.add(p.name);
  }
  return model.plots.map((plot) => {
    const title = layout.legend?.rows.find((r) => r.index === plot.index)?.label;
    const marks = palettes[plot.kind];
    const n = counts[plot.kind]++;
    const label = labelOf(title, plot.name || `${plot.kind} ${n + 1}`);
    return {
      plot,
      name: repeated.has(plot.name) ? `${label} [${plot.index + 1}]` : label,
      glyph: marks[n] ?? String.fromCharCode(65 + (plot.index % 26)),
      color: colors[plot.index % colors.length],
    };
  });
}

function writeLegend(grid: ChartGrid, series: readonly Series[], top: number): number {
  let row = top;
  for (const s of series) {
    grid.write(
      0,
      row,
      s.glyph,
      'series',
      s.plot.index,
      s.color ? { foreground: s.color } : undefined
    );
    grid.write(2, row++, s.name, 'label', s.plot.index);
    for (const [i, label] of (s.plot.pointLabels ?? []).entries()) {
      if (label) grid.write(2, row++, `${s.plot.data[i]?.x ?? i}: ${label}`, 'label', s.plot.index);
    }
  }
  return row;
}

export function ascii(model: XyChartModel, layout: XyChartLayout, ctx: TextRenderContext): string {
  const grid = new ChartGrid(ctx.styleCells);
  const glyph = glyphSetOf(ctx.config);
  const unicode = glyph.name === 'unicode';
  const axes = axesFor(layout, asciiOptions(ctx.config).maxWidth);
  const top = layout.title ? 1 : 0;
  if (layout.title) grid.write(0, 0, labelOf(layout.title), 'label');
  const keys = drawAxes(grid, axes, top, glyph);
  const colors = paletteOf(ctx);
  const series = plotSeries(model, layout, unicode, colors);
  const marks = plotMarks(axes, series, unicode ? '·' : '.');
  const y = top + (axes.v.title ? 1 : 0);
  keys.push(...drawMarks(grid, marks, axes.margin, y, unicode ? '×' : 'X'));
  let row = y + axes.v.cells + 3 + (axes.h.title ? 1 : 0);
  row = writeLegend(grid, series, row);
  for (const key of keys) grid.write(0, row++, key, 'label');
  if (colors.length && !ctx.styleCells)
    ctx.warn(
      asciiDropped(
        'style',
        model.plots.map((p) => p.ast),
        'plot colors'
      )
    );
  return grid.toString();
}
