import { drawText, type Canvas } from '@mermaid-js/core/ascii';
import { Style, type MeasuredLabel } from '@mermaid-js/core/text';
import type { StyledTextRun } from '@mermaid-js/core';

type Owner = Omit<StyledTextRun, 'text'>;

/** Write a left-aligned multiline label without splitting the measured emphasis runs. */
export function drawMeasuredLabel(
  canvas: Canvas,
  measured: MeasuredLabel,
  x: number,
  y: number,
  series?: number,
  style?: StyledTextRun['style']
): number {
  measured.lines.forEach((runs, i) => {
    let col = x + (measured.indents[i] ?? 0);
    for (const run of runs) {
      if (canvas.ownership) {
        const bold = Boolean(run.style & Style.Bold);
        const italic = Boolean(run.style & Style.Italic);
        canvas.ownership.owner = {
          role: 'label',
          ...(series !== undefined && { series }),
          ...(style || bold || italic
            ? { style: { ...style, ...(bold && { bold }), ...(italic && { italic }) } }
            : {}),
        };
      }
      col = drawText(canvas, col, y + i, run.text);
    }
  });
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
