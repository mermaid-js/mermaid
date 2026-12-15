import type { TextRenderContext } from '@mermaid-js/core';
import { asciiOptions, checkCellWork } from '@mermaid-js/core/ascii';
import { droppedFeatures } from '@mermaid-js/shared/ascii';
import { ChartEmphasis, ChartGrid, chartColor, scaledBar } from '@mermaid-js/shared/ascii/chart';
import type { PieLayout } from './layout/types.ts';
import type { PieModel } from './model.ts';
import { pieSum } from './shares.ts';

export function ascii(model: PieModel, layout: PieLayout, ctx: TextRenderContext): string {
  const grid = new ChartGrid(ctx.styleCells, ctx.limits.maxLayoutWork);
  const { maxWidth, charset } = asciiOptions(ctx.config);
  const labelWidth = layout.legend.reduce((max, row) => Math.max(max, row.label.text.width), 0);
  const capacity = Math.max(1, Math.min(20, (maxWidth ?? Infinity) - labelWidth - 8));
  const { unit, sum } = pieSum(model.sections.map((s) => s.value));
  const rows = layout.legend.reduce(
    (n, row) => n + Math.max(1, row.label.text.lines.length),
    layout.title?.text.lines.length ?? 0
  );
  const width = Math.max(
    layout.title?.text.width ?? 0,
    layout.legend.length ? labelWidth + 2 + capacity + 2 + 2 : 0
  );
  checkCellWork(width * rows, ctx.limits.maxLayoutWork);
  let y = layout.title
    ? grid.label(0, 0, layout.title.text, undefined, chartColor(ctx, 'pieTitleTextColor'))
    : 0;
  for (const row of layout.legend) {
    const section = model.sections[row.index]!;
    const share = sum === 0 ? 0 : section.value / unit / sum;
    const percent = (share * 100).toFixed(0) + '%';
    const color = chartColor(ctx, `pie${row.colour + 1}`);
    const next = grid.label(0, y, row.label.text, row.index, chartColor(ctx, 'pieLegendTextColor'));
    const bar = scaledBar(share, capacity, charset);
    const x = labelWidth + 2;
    grid.write(x, y, bar, 'series', row.index, color ? { foreground: color } : undefined);
    const ink = chartColor(ctx, 'pieSectionTextColor');
    grid.write(
      x + capacity + 2,
      y,
      percent,
      'label',
      row.index,
      ink ? { foreground: ink } : undefined
    );
    y = Math.max(y + 1, next);
  }
  reportDrops(model, layout, ctx);
  return grid.toString();
}

function reportDrops(model: PieModel, layout: PieLayout, ctx: TextRenderContext): void {
  const dropped = droppedFeatures(
    { style: 'slice and text colors', accessibility: 'accessibility metadata' },
    { accessibility: ['AccTitle', 'AccDescr'] }
  );
  if (model.accTitle || model.accDescr) dropped.add('accessibility');
  const emphasis = new ChartEmphasis(ctx);
  emphasis.title(layout.title?.text);
  if (!ctx.styleCells && layout.title && chartColor(ctx, 'pieTitleTextColor')) {
    const titles = ctx.ast?.children?.filter((n) => n.type === 'Title');
    dropped.add('style', titles?.[titles.length - 1]?.id);
  }
  const legendColor = chartColor(ctx, 'pieLegendTextColor');
  const percentColor = chartColor(ctx, 'pieSectionTextColor');
  for (const row of layout.legend) {
    const color = chartColor(ctx, `pie${row.colour + 1}`);
    const labelColor = row.label.text.width > 0 ? legendColor : undefined;
    if ((color || labelColor || percentColor) && !ctx.styleCells) dropped.add('style', row.ast);
    emphasis.check(row.ast, row.label.text);
  }
  emphasis.finish();
  for (const w of dropped.warnings(ctx.ast)) ctx.warn(w);
}
