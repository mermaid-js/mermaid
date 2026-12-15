import { drawText, type Canvas } from '@mermaid-js/core/ascii';
import { Style, type MeasuredLabel } from '@mermaid-js/core/text';
import type { StyledTextRun, TextRenderContext } from '@mermaid-js/core';
import { parseColor } from '@mermaid-js/core/theme';
import { asciiDropped } from './diagram.ts';
import { runCellWidths } from './run-widths.ts';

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
  const owners = canvas.ownership;
  const previous = owners?.owner;
  if (owners) owners.owner = owner;
  try {
    drawText(canvas, x, y, text);
  } finally {
    if (owners && previous) owners.owner = previous;
  }
}

/** Report the source occurrences whose inline label decorations cannot survive the selected output. */
export function warnLostLabelStyles(
  ctx: TextRenderContext,
  title: MeasuredLabel | undefined,
  fields: readonly { label: MeasuredLabel | undefined; ast: string | undefined }[]
): void {
  // A terminal already draws monospace. Styled runs additionally represent bold and italic.
  const retained = Style.Mono | (ctx.styleCells ? Style.Bold | Style.Italic : 0);
  let titleAst: string | undefined;
  for (const n of ctx.ast?.children ?? []) if (n.type === 'Title') titleAst = n.id;
  const lost = [{ label: title, ast: titleAst }, ...fields].filter(({ label }) =>
    label?.lines.some((line) => line.some((run) => (run.style & ~retained) !== 0))
  );
  if (lost.length) {
    const ids = new Set(lost.flatMap(({ ast }) => (ast ? [ast] : [])));
    ctx.warn(asciiDropped('emphasis', [...ids], 'support for some inline label styles'));
  }
}

/** Core tracks derived author values; older structural providers expose their config directly. */
export function authorColour(
  ctx: TextRenderContext,
  name: string | undefined,
  section?: string
): string | undefined {
  const variables: unknown = ctx.config.themeVariables;
  if (!name || !variables || typeof variables !== 'object') return undefined;
  if (ctx.theme.authorColor) return ctx.theme.authorColor(name);
  const values = variables as Readonly<Record<string, unknown>>;
  const nested = section && values[section];
  const key = section ? name.slice(section.length) : '';
  const fallback =
    nested && typeof nested === 'object'
      ? (nested as Record<string, unknown>)[key.charAt(0).toLowerCase() + key.slice(1)]
      : undefined;
  const value = values[name] ?? fallback;
  return typeof value === 'string' ? value : undefined;
}

/** One render's checked author colours and the diagnostic for colours the selected output drops. */
export class TextColours {
  private readonly dropped = new Set<string | undefined>();

  constructor(private readonly ctx: TextRenderContext) {}

  lose(ast?: string): void {
    this.dropped.add(ast);
  }

  literal(value: unknown, ast?: string): string | undefined {
    if (value === undefined || value === null || value === '') return undefined;
    if (this.ctx.styleCells && typeof value === 'string' && parseColor(value)) return value;
    this.lose(ast);
    return undefined;
  }

  resolved(name: string | undefined): string | undefined {
    return authorColour(this.ctx, name);
  }

  /** A drawing's theme colour, with the source occurrence that loses it in plain output. */
  theme(name: string, ast?: string, section?: string): string | undefined {
    return this.literal(authorColour(this.ctx, name, section), ast);
  }

  variable(name: string | undefined, paint?: unknown): string | undefined {
    const value = this.resolved(name);
    if (value === undefined) return undefined;
    return this.literal(typeof paint === 'string' && parseColor(paint) ? paint : value);
  }

  finish(): void {
    if (this.dropped.size)
      this.ctx.warn(
        asciiDropped(
          'style',
          [...this.dropped].filter((id): id is string => id !== undefined),
          'support for some visual styling'
        )
      );
  }
}

export function textInk(foreground?: string, background?: string): Pick<StyledTextRun, 'style'> {
  if (!foreground && !background) return {};
  return { style: { ...(foreground && { foreground }), ...(background && { background }) } };
}
