import type { TextRenderContext } from '@mermaid-js/core';
import { asciiOptions, checkCellWork } from '@mermaid-js/core/ascii';
import { warnTextAccessibility } from '@mermaid-js/shared/ascii';
import { ChartEmphasis, ChartGrid, scaledBar } from '@mermaid-js/shared/ascii/chart';
import { TextColours } from '@mermaid-js/shared/ascii/labels';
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
  const colours = new TextColours(ctx);
  const titles = ctx.ast?.children?.filter((n) => n.type === 'Title');
  const titleAst = titles?.[titles.length - 1]?.id;
  let y = layout.title
    ? grid.label(0, 0, layout.title.text, undefined, colours.theme('pieTitleTextColor', titleAst))
    : 0;
  for (const row of layout.legend) {
    const section = model.sections[row.index]!;
    const share = sum === 0 ? 0 : section.value / unit / sum;
    const percent = (share * 100).toFixed(0) + '%';
    const color = colours.theme(`pie${row.colour + 1}`, row.ast);
    const next = grid.label(
      0,
      y,
      row.label.text,
      row.index,
      row.label.text.width ? colours.theme('pieLegendTextColor', row.ast) : undefined
    );
    const bar = scaledBar(share, capacity, charset);
    const x = labelWidth + 2;
    grid.write(x, y, bar, 'series', row.index, color ? { foreground: color } : undefined);
    const ink = colours.theme('pieSectionTextColor', row.ast);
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
  colours.finish();
  reportDrops(model, layout, ctx);
  return grid.toString();
}

function reportDrops(model: PieModel, layout: PieLayout, ctx: TextRenderContext): void {
  warnTextAccessibility(model, ctx);
  const emphasis = new ChartEmphasis(ctx);
  emphasis.title(layout.title?.text);
  for (const row of layout.legend) emphasis.check(row.ast, row.label.text);
  emphasis.finish();
}
