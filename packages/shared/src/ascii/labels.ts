import { drawText, type Canvas } from '@mermaid-js/core/ascii';
import { Style, type MeasuredLabel } from '@mermaid-js/core/text';
import { runCellWidths } from './run-widths.ts';
import type { StyledTextRun, TextRenderContext } from '@mermaid-js/core';

export { runCellWidths };

export type Owner = Omit<StyledTextRun, 'text'>;

export interface LabelPaint {
  mark?: TextRenderContext['styleCells'];
  series?: number | undefined;
  style?: StyledTextRun['style'];
}

/** Segment the full line before mapping style changes onto printable cells. */
export function drawLabelLine(
  canvas: Canvas,
  x: number,
  y: number,
  runs: MeasuredLabel['lines'][number],
  paint: LabelPaint
): void {
  const text = runs.map((run) => run.text).join('');
  drawText(canvas, x, y, text);
  if (!paint.mark) return;
  const widths = runCellWidths(runs, text);
  let col = x;
  for (const [i, run] of runs.entries()) {
    const width = widths[i]!;
    if (!width) continue;
    const bold = Boolean(run.style & Style.Bold);
    const italic = Boolean(run.style & Style.Italic);
    paint.mark(col, y, width, {
      role: 'label',
      ...(paint.series !== undefined && { series: paint.series }),
      ...((paint.style !== undefined || bold || italic) && {
        style: { ...paint.style, ...(bold && { bold }), ...(italic && { italic }) },
      }),
    });
    col += width;
  }
}

export function drawMeasuredLabel(
  canvas: Canvas,
  measured: MeasuredLabel,
  x: number,
  y: number,
  series?: number,
  style?: StyledTextRun['style']
): number {
  const owners = canvas.ownership;
  const paint: LabelPaint = { mark: owners?.mark.bind(owners), series, style };
  measured.lines.forEach((runs, i) =>
    drawLabelLine(canvas, x + (measured.indents[i] ?? 0), y + i, runs, paint)
  );
  return Math.max(1, measured.lines.length);
}

/** Set ownership at the point a glyph or text run is drawn. */
export function drawOwnedText(
  canvas: Canvas,
  x: number,
  y: number,
  text: string,
  owner: Owner
): void {
  if (canvas.ownership) canvas.ownership.owner = owner;
  drawText(canvas, x, y, text);
}
