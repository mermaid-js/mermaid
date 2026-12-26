import type { TextRenderContext } from '@mermaid-js/core';
import { asciiOptions, cellWidth } from '@mermaid-js/core/ascii';
import { layoutLabel, type MeasuredLabel } from '@mermaid-js/core/text';
import { readLabel } from '@mermaid-js/core/text/markdown-warning';
import { warnTextAccessibility } from '@mermaid-js/shared/ascii';
import { TextColours } from '@mermaid-js/shared/ascii/labels';
import { ChartEmphasis, ChartGrid, scaledBar } from '@mermaid-js/shared/ascii/chart';
import { relativeRadius } from './layout/curve.ts';
import type { RadarLayout } from './layout/types.ts';
import type { RadarModel } from './model.ts';

interface Column {
  readonly index: number;
  readonly label: MeasuredLabel;
  readonly headerWidth: number;
  readonly digits: number;
  readonly color: string | undefined;
}

function labelCells(label: MeasuredLabel): number {
  return label.lines.reduce((max, runs, i) => {
    const text = runs.map((r) => r.text).join('');
    return Math.max(max, (label.indents[i] ?? 0) + cellWidth(text));
  }, 0);
}

const columnWidth = (c: Column, capacity: number): number =>
  Math.max(c.headerWidth, c.digits + 1 + capacity);

/** Choose the longest common bar that fits beside the widest printed header lines. */
function barCapacity(columns: readonly Column[], axisWidth: number, maxWidth?: number): number {
  if (maxWidth === undefined) return 10;
  for (let capacity = 10; capacity > 1; capacity--) {
    const width = columns.reduce((total, c) => total + 2 + columnWidth(c, capacity), axisWidth);
    if (width <= maxWidth) return capacity;
  }
  return 1;
}

function columnsOf(
  model: RadarModel,
  layout: RadarLayout,
  ctx: TextRenderContext,
  colours: TextColours
): Column[] {
  const legend = new Map(layout.legend.map((row) => [row.index, row.label.text]));
  return layout.curves.map((drawn) => {
    const curve = model.curves[drawn.index]!;
    let label = legend.get(drawn.index);
    if (!label) {
      const raw = curve.markdown ? curve.label.slice(1, -1) : curve.label;
      const source = readLabel(raw, { markdown: curve.markdown }, ctx);
      label = layoutLabel(source.text, layout.fonts.legend, Infinity, ctx.measurer, {
        ...source,
        ...(ctx.inline && { inline: ctx.inline }),
      });
    }
    const digits = curve.entries.reduce((max, e) => Math.max(max, cellWidth(String(e.value))), 0);
    return {
      index: drawn.index,
      label,
      headerWidth: labelCells(label),
      digits,
      color: colours.theme(`cScale${drawn.slot}`, curve.astId),
    };
  });
}

export function ascii(model: RadarModel, layout: RadarLayout, ctx: TextRenderContext): string {
  warnTextAccessibility(model, ctx);
  const grid = new ChartGrid(ctx.styleCells, ctx.limits.maxLayoutWork);
  const { maxWidth, charset } = asciiOptions(ctx.config);
  const colours = new TextColours(ctx);
  const columns = columnsOf(model, layout, ctx, colours);
  const emphasis = new ChartEmphasis(ctx);
  emphasis.check(model.titleAstId, layout.title?.text);
  for (const c of columns) emphasis.check(model.curves[c.index]!.astId, c.label);
  for (const spoke of layout.spokes) emphasis.check(spoke.ast, spoke.label.text);
  emphasis.finish();
  const axisWidth = layout.spokes.reduce((w, s) => Math.max(w, labelCells(s.label.text)), 4);
  const capacity = barCapacity(columns, axisWidth, maxWidth);
  const textInk = (ast?: string) => colours.theme('textColor', ast);
  const top = layout.title
    ? grid.label(0, 0, layout.title.text, undefined, textInk(model.titleAstId))
    : 0;
  if (!layout.spokes.length && !columns.length) {
    colours.finish();
    return grid.toString();
  }
  grid.write(0, top, 'Axis', 'axis');
  const left: number[] = [];
  let x = axisWidth + 2;
  let y = top + 1;
  for (const c of columns) {
    left.push(x);
    y = Math.max(y, grid.label(x, top, c.label, c.index, textInk(model.curves[c.index]!.astId)));
    x += columnWidth(c, capacity) + 2;
  }
  for (const spoke of layout.spokes) {
    const ink = textInk(spoke.ast);
    const next = grid.label(0, y, spoke.label.text, undefined, ink);
    columns.forEach((c, i) => {
      const value = model.curves[c.index]!.entries[spoke.index]!.value;
      const share = relativeRadius(value, layout.min, layout.max, 1);
      const col = left[i]!;
      grid.write(col, y, String(value), 'label', c.index, ink ? { foreground: ink } : undefined);
      grid.write(
        col + c.digits + 1,
        y,
        scaledBar(share, capacity, charset),
        'series',
        c.index,
        c.color ? { foreground: c.color } : undefined
      );
    });
    y = Math.max(y + 1, next);
  }
  colours.finish();
  return grid.toString();
}
