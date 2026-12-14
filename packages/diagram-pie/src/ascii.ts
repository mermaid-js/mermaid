import type { TextRenderContext } from '@mermaid-js/core';
import { asciiOptions } from '@mermaid-js/core/ascii';
import { Style } from '@mermaid-js/core/text';
import { droppedFeatures } from '@mermaid-js/shared/ascii';
import { ChartGrid, chartColor } from '@mermaid-js/shared/ascii/chart';
import type { PieLayout } from './layout/types.ts';
import type { PieModel } from './model.ts';
import { pieSum } from './shares.ts';

export function ascii(model: PieModel, layout: PieLayout, ctx: TextRenderContext): string {
  const grid = new ChartGrid(ctx.styleCells);
  const { maxWidth, charset } = asciiOptions(ctx.config);
  const glyph = charset === 'ascii' ? '#' : '█';
  const labelWidth = layout.legend.reduce((max, row) => Math.max(max, row.label.text.width), 0);
  const capacity = Math.max(1, Math.min(20, (maxWidth ?? Infinity) - labelWidth - 8));
  const { unit, sum } = pieSum(model.sections.map((s) => s.value));
  let y = layout.title
    ? grid.label(0, 0, layout.title.text, undefined, chartColor(ctx, 'pieTitleTextColor'))
    : 0;
  for (const row of layout.legend) {
    const section = model.sections[row.index]!;
    const share = sum === 0 ? 0 : section.value / unit / sum;
    const percent = (share * 100).toFixed(0) + '%';
    const width = Math.round(share * capacity);
    const color = chartColor(ctx, `pie${row.colour + 1}`);
    const next = grid.label(0, y, row.label.text, row.index, chartColor(ctx, 'pieLegendTextColor'));
    const bar = width === 0 && section.value > 0 ? '.' : glyph.repeat(width);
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
    y = next;
  }
  reportDrops(model, layout, ctx);
  return grid.toString();
}

function reportDrops(model: PieModel, layout: PieLayout, ctx: TextRenderContext): void {
  const dropped = droppedFeatures(
    { style: 'slice color', emphasis: 'label formatting', accessibility: 'accessibility metadata' },
    { accessibility: ['AccTitle', 'AccDescr'] }
  );
  if (model.accTitle || model.accDescr) dropped.add('accessibility');
  const shownStyles = ctx.styleCells ? Style.Bold | Style.Italic : 0;
  for (const row of layout.legend) {
    const color = chartColor(ctx, `pie${row.colour + 1}`);
    if (color && !ctx.styleCells) dropped.add('style', row.ast);
    if (row.label.text.lines.some((line) => line.some((run) => (run.style & ~shownStyles) !== 0)))
      dropped.add('emphasis', row.ast);
  }
  for (const w of dropped.warnings(ctx.ast)) ctx.warn(w);
}
