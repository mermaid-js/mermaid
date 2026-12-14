import type { StyledTextRun, TextRenderContext, TextRole } from '@mermaid-js/core';
import { Canvas, cellWidth, drawText } from '@mermaid-js/core/ascii';
import { Style, type MeasuredLabel } from '@mermaid-js/core/text';
import { parseColor } from '@mermaid-js/core/theme';

type RunStyle = StyledTextRun['style'];

/** Text in cell coordinates. The optional sink records exactly the cells that own each mark. */
export class ChartGrid {
  private readonly canvas = new Canvas();

  constructor(private readonly mark: TextRenderContext['styleCells']) {}

  write(
    x: number,
    y: number,
    text: string,
    role: TextRole,
    series?: number,
    style?: RunStyle
  ): void {
    drawText(this.canvas, x, y, text);
    this.mark?.(x, y, cellWidth(text), {
      role,
      ...(series !== undefined && { series }),
      ...(style && { style }),
    });
  }

  label(x: number, y: number, label: MeasuredLabel, series?: number, foreground?: string): number {
    label.lines.forEach((runs, i) => {
      let col = x;
      for (const run of runs) {
        const end = drawText(this.canvas, col, y + i, run.text);
        if (this.mark) {
          const bold = (run.style & Style.Bold) !== 0;
          const italic = (run.style & Style.Italic) !== 0;
          this.mark(col, y + i, end - col, {
            role: 'label',
            ...(series !== undefined && { series }),
            ...((foreground || bold || italic) && {
              style: {
                ...(foreground && { foreground }),
                ...(bold && { bold }),
                ...(italic && { italic }),
              },
            }),
          });
        }
        col = end;
      }
    });
    return y + label.lines.length;
  }

  toString(): string {
    return this.canvas.toString();
  }
}

/** Only an author's explicit literal overrides the terminal/editor palette. */
export function chartColor(
  ctx: TextRenderContext,
  name: string,
  section?: string
): string | undefined {
  const variables: unknown = ctx.config.themeVariables;
  if (!variables || typeof variables !== 'object') return undefined;
  const values = variables as Readonly<Record<string, unknown>>;
  const nested = section && values[section];
  const key = section ? name.slice(section.length) : '';
  const fallback =
    nested && typeof nested === 'object'
      ? (nested as Record<string, unknown>)[key.charAt(0).toLowerCase() + key.slice(1)]
      : undefined;
  const value = values[name] ?? fallback;
  return typeof value === 'string' && parseColor(value) ? value : undefined;
}

/** One common linear scale, with a dot for positive amounts smaller than a printable cell. */
export function scaledBar(share: number, capacity: number, charset: 'ascii' | 'unicode'): string {
  const count = Math.round(Math.max(0, Math.min(1, share)) * capacity);
  if (count === 0 && share > 0) return '.';
  return (charset === 'ascii' ? '#' : '█').repeat(count);
}
