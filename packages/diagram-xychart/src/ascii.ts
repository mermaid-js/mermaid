import type { TextRenderContext } from '@mermaid-js/core';
import { TextColours } from '@mermaid-js/shared/ascii/labels';
import { checkPalette } from '@mermaid-js/core/theme';
import { asciiOptions, cellWidth } from '@mermaid-js/core/ascii';
import { asciiDropped, glyphSetOf, warnTextAccessibility } from '@mermaid-js/shared/ascii';
import { chartLabel, ChartEmphasis, ChartGrid } from '@mermaid-js/shared/ascii/chart';
import { axesFor, drawAxes, labelOf } from './ascii/axes.ts';
import { drawMarks, plotMarks, type Series } from './ascii/marks.ts';
import { readLabel } from '@mermaid-js/core/text/markdown-warning';
import { textMeasure } from './layout/text.ts';
import type { XyChartLayout } from './layout/types.ts';
import type { XyChartModel } from './model.ts';

function paletteOf(ctx: TextRenderContext): readonly string[] {
  if (!ctx.config.themeVariables) return [];
  if (ctx.theme.authorColor) {
    return ctx.theme.authorColor('xyChartPlotColorPalette')
      ? ctx.theme.palette('xyChartPlotColorPalette')
      : [];
  }
  const vars = ctx.config.themeVariables as Record<string, unknown> | undefined;
  const nested = vars?.xyChart as Record<string, unknown> | undefined;
  const flat = vars?.xyChartPlotColorPalette;
  const raw = flat && (!Array.isArray(flat) || flat.length) ? flat : nested?.plotColorPalette;
  if (!checkPalette(raw)?.length && !checkPalette(vars?.plotColorArray)?.length) return [];
  return ctx.theme.palette('xyChartPlotColorPalette');
}

function plotSeries(
  model: XyChartModel,
  layout: XyChartLayout,
  unicode: boolean,
  colorFor: (plot: XyChartModel['plots'][number]) => string | undefined,
  ctx: TextRenderContext
): Series[] {
  const texts = textMeasure(
    ctx.measurer,
    ctx.inline,
    (text, options) => readLabel(text, options, ctx),
    model.markdownStrings
  );
  const measure = (text: string) =>
    chartLabel(texts.label(text, { family: 'monospace', size: 1, weight: 400 }).label, text);
  const palettes = { bar: unicode ? '█▓▒▤' : '#%&=', line: unicode ? '●◆▲■' : 'o*^@' };
  const counts = { bar: 0, line: 0 };
  const series = model.plots.map((plot) => {
    const title = layout.legend?.rows.find((r) => r.index === plot.index)?.label;
    const marks = palettes[plot.kind];
    const n = counts[plot.kind]++;
    const label = title ? labelOf(title) : measure(plot.name || `${plot.kind} ${n + 1}`);
    return {
      plot,
      name: label.text,
      label,
      labels: (plot.pointLabels ?? []).flatMap((raw, i) => {
        const datum = plot.data[i];
        return raw && datum?.y !== undefined
          ? [{ category: measure(String(datum.x)), label: measure(raw) }]
          : [];
      }),
      glyph: marks[n] ?? String.fromCharCode(65 + (plot.index % 26)),
      color: colorFor(plot),
    };
  });
  return uniqueNames(series);
}

function uniqueNames(series: readonly Series[]): Series[] {
  const names = new Set<string>();
  const repeated = new Set<string>();
  for (const { name } of series) {
    if (names.has(name)) repeated.add(name);
    names.add(name);
  }
  return series.map((entry) => {
    if (!repeated.has(entry.name)) return entry;
    const suffix = ` [${entry.plot.index + 1}]`;
    let name = entry.name + suffix;
    while (names.has(name)) name += suffix;
    return { ...entry, name };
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
    grid.write(2, row++, { ...s.label, text: s.name }, 'label', s.plot.index);
    for (const { category, label } of s.labels) {
      if (!label.text) continue;
      grid.write(2, row, category, 'label', s.plot.index);
      const end = 2 + cellWidth(category.text);
      grid.write(end, row, ': ', 'label', s.plot.index);
      grid.write(end + 2, row++, label, 'label', s.plot.index);
    }
  }
  return row;
}

export function ascii(model: XyChartModel, layout: XyChartLayout, ctx: TextRenderContext): string {
  warnTextAccessibility(model, ctx);
  const grid = new ChartGrid(ctx.styleCells, ctx.limits.maxLayoutWork);
  const glyph = glyphSetOf(ctx.config);
  const unicode = glyph.name === 'unicode';
  const axes = axesFor(layout, asciiOptions(ctx.config).maxWidth);
  const top = layout.title ? 1 : 0;
  if (layout.title) grid.write(0, 0, labelOf(layout.title), 'label');
  const ticks = drawAxes(grid, axes, top, glyph);
  const colors = paletteOf(ctx);
  const colours = new TextColours(ctx);
  const series = plotSeries(
    model,
    layout,
    unicode,
    (plot) => colours.literal(colors[plot.index % colors.length], plot.ast),
    ctx
  );
  const marks = plotMarks(axes, series, unicode ? '·' : '.');
  const y = top + (axes.v.title.text ? 1 : 0);
  const keys = drawMarks(grid, marks, axes.margin, y, unicode ? '×' : 'X');
  let row = y + axes.v.cells + 3 + (axes.h.title.text ? 1 : 0);
  row = writeLegend(grid, series, row);
  for (const tick of ticks) {
    grid.write(0, row, tick.prefix, 'label');
    grid.write(tick.prefix.length, row++, tick.value, 'label');
  }
  for (const key of keys) grid.write(0, row++, key, 'label');
  colours.finish();
  const labelledBars = layout.plots.flatMap((p) =>
    p.kind === 'bar' && p.dataLabels.length ? [p.ast] : []
  );
  if (labelledBars.length) ctx.warn(asciiDropped('data-label', labelledBars, 'numeric bar labels'));
  const whiskered = layout.plots.flatMap((p) => (p.errorBars ? [p.ast] : []));
  if (whiskered.length) ctx.warn(asciiDropped('error-bar', whiskered, 'error bars'));
  reportEmphasis(model, layout, ctx, series);
  return grid.toString();
}

function reportEmphasis(
  model: XyChartModel,
  layout: XyChartLayout,
  ctx: TextRenderContext,
  series: Series[]
): void {
  const loss = new ChartEmphasis(ctx);
  loss.check(model.titleAst, layout.title?.label);
  for (const a of [layout.xAxis, layout.yAxis]) {
    loss.check(a.ast, a.title?.label);
    for (const t of a.ticks) loss.check(a.ast, t.label?.label);
  }
  for (const s of series) {
    loss.check(s.plot.ast, s.label.measured);
    for (const p of s.labels) loss.check(s.plot.ast, p.label.measured);
  }
  loss.finish();
}
