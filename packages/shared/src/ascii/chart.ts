import type { StyledTextRun, TextRenderContext, TextRole } from '@mermaid-js/core';
import { Canvas, cellWidth, drawText } from '@mermaid-js/core/ascii';
import { Style, type MeasuredLabel } from '@mermaid-js/core/text';
import { asciiDropped } from './diagram.ts';
import { drawLabelLine, runCellWidths } from './labels.ts';
import { parseColor } from '@mermaid-js/core/theme';

export type RunStyle = StyledTextRun['style'];

/** A chart label flattened into one row, with the original runs for cell ownership. */
export interface ChartLabel {
  text: string;
  measured?: MeasuredLabel;
}
export function chartLabel(measured: MeasuredLabel | undefined, fallback = ''): ChartLabel {
  if (!measured) return { text: fallback };
  return {
    text: measured.lines.map((line) => line.map((r) => r.text).join('')).join(' '),
    measured,
  };
}
/** Text in cell coordinates. The optional sink records exactly the cells that own each mark. */
export class ChartGrid {
  private readonly canvas = new Canvas();

  constructor(private readonly mark: TextRenderContext['styleCells']) {}

  write(
    x: number,
    y: number,
    label: string | ChartLabel,
    role: TextRole,
    series?: number,
    style?: RunStyle
  ): void {
    const text = typeof label === 'string' ? label : label.text;
    drawText(this.canvas, x, y, text);
    if (!this.mark) return;
    const owner = { role, ...(series !== undefined && { series }), ...(style && { style }) };
    this.mark(x, y, cellWidth(text), owner);
    if (typeof label !== 'string' && label.measured) this.markInline(x, y, label.measured, owner);
  }

  private markInline(
    x: number,
    y: number,
    label: MeasuredLabel,
    owner: Omit<StyledTextRun, 'text'>
  ): void {
    let col = x;
    for (const line of label.lines) {
      const widths = runCellWidths(line, line.map((run) => run.text).join(''));
      for (const [i, run] of line.entries()) {
        const width = widths[i]!;
        this.markRun(col, y, width, run.style, owner);
        col += width;
      }
      col++;
    }
  }

  private markRun(
    x: number,
    y: number,
    width: number,
    bits: number,
    owner: Omit<StyledTextRun, 'text'>
  ): void {
    const bold = (bits & Style.Bold) !== 0,
      italic = (bits & Style.Italic) !== 0;
    this.mark?.(
      x,
      y,
      width,
      bold || italic
        ? { ...owner, style: { ...owner.style, ...(bold && { bold }), ...(italic && { italic }) } }
        : owner
    );
  }

  label(x: number, y: number, label: MeasuredLabel, series?: number, foreground?: string): number {
    const paint = { mark: this.mark, series, style: foreground ? { foreground } : undefined };
    label.lines.forEach((runs, i) =>
      drawLabelLine(this.canvas, x + (label.indents[i] ?? 0), y + i, runs, paint)
    );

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

/** Record unsupported emphasis against each authored label and emit one diagnostic per diagram. */
export class ChartEmphasis {
  private readonly ids = new Set<string>();
  private dropped = false;
  constructor(private readonly ctx: TextRenderContext) {}
  check(id: string | undefined, label: MeasuredLabel | undefined): void {
    const supported = Style.Mono | (this.ctx.styleCells ? Style.Bold | Style.Italic : 0);
    if (!label?.lines.some((line) => line.some((run) => (run.style & ~supported) !== 0))) return;
    if (id !== undefined) this.ids.add(id);
    this.dropped = true;
  }
  title(label: MeasuredLabel | undefined): void {
    const titles = this.ctx.ast?.children?.filter((n) => n.type === 'Title');
    const ast = titles?.[titles.length - 1]?.id;
    this.check(ast, label);
  }
  finish(): void {
    if (this.dropped) this.ctx.warn(asciiDropped('emphasis', [...this.ids], 'label formatting'));
  }
}
