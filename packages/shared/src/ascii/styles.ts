import type { TitleMarker } from './diagram.ts';
import { runCellWidths } from './run-widths.ts';
import type { StyledTextRun, TextRenderContext, TextRole } from '@mermaid-js/core';
import type { Canvas, CellRect } from '@mermaid-js/core/ascii';
import type { CheckedStyle } from '@mermaid-js/core/svg';
import { Style, type MeasuredLabel } from '@mermaid-js/core/text';
import { parseColor } from '@mermaid-js/core/theme';

const color = (value: unknown) =>
  typeof value === 'string' && parseColor(value) ? value : undefined;

function slanted(checked: CheckedStyle | undefined, bits: number): boolean {
  return Boolean(bits & Style.Italic) || (checked?.text['font-style'] ?? 'normal') !== 'normal';
}

export function ownerFor(
  role: TextRole,
  checked?: CheckedStyle,
  bits = 0
): Omit<StyledTextRun, 'text'> {
  const label = role === 'label';
  const foreground =
    role === 'fill' ? undefined : color(label ? checked?.text.fill : checked?.shape.stroke);
  const background = role === 'fill' || label ? color(checked?.shape.fill) : undefined;
  const weight = checked?.text['font-weight'];
  const bold =
    label && (Boolean(bits & Style.Bold) || weight === 'bold' || String(weight) === '700');
  const italic = label && slanted(checked, bits);
  return {
    role,
    ...(foreground || background || bold || italic
      ? {
          style: {
            ...(foreground && { foreground }),
            ...(background && { background }),
            ...(bold && { bold }),
            ...(italic && { italic }),
          },
        }
      : {}),
  };
}

export function droppedStyleKeys(checked: CheckedStyle, edge: boolean): string[] {
  const shape = Object.entries(checked.shape).filter(([key, value]) => {
    if (edge && key === 'fill') return value !== 'none';
    return (key !== 'stroke' && key !== 'fill') || !color(value);
  });
  const text = Object.entries(checked.text).filter(([key, value]) => {
    if (key === 'fill') return !color(value);
    return !(
      (key === 'font-weight' && ['bold', 'normal', '400', '700'].includes(String(value))) ||
      (key === 'font-style' && ['italic', 'oblique', 'normal'].includes(String(value)))
    );
  });
  return [...shape.map(([key]) => 'shape.' + key), ...text.map(([key]) => 'text.' + key)];
}

export function partiallyStyled(checked: CheckedStyle, edge: boolean): boolean {
  return droppedStyleKeys(checked, edge).length > 0;
}

export function boxOwnership(
  canvas: Canvas,
  checked: CheckedStyle | undefined,
  rect: CellRect
): void {
  const owners = canvas.ownership;
  if (!owners) return;
  const fill = ownerFor('fill', checked);
  for (let y = rect.y + 1; y < rect.y + rect.height - 1; y++)
    owners.mark(rect.x + 1, y, rect.width - 2, fill);
  owners.owner = ownerFor('border', checked);
}

export function labelOwnership(
  canvas: Canvas,
  label: MeasuredLabel,
  x: number,
  y: number,
  width: number,
  {
    style,
    base = 0,
    leftAligned,
    centerLines,
  }: {
    style?: CheckedStyle | undefined;
    base?: number;
    leftAligned?: boolean;
    centerLines?: boolean;
  } = {}
): void {
  if (!canvas.ownership) return;
  label.lines.forEach((runs, i) => {
    let col =
      label.left && !centerLines
        ? x + Math.floor((width - label.width) / 2) + (label.indents[i] ?? 0)
        : x + Math.floor((width - (label.widths[i] ?? 0)) / 2);
    if (leftAligned) col = x;
    const widths = runCellWidths(runs);
    for (const [j, run] of runs.entries()) {
      const cells = widths[j]!;
      canvas.ownership?.mark(col, y + i, cells, ownerFor('label', style, base | run.style));
      col += cells;
    }
  });
}

export type StyleCells = NonNullable<TextRenderContext['styleCells']>;
export interface Run {
  text: string;
  style: number;
}

/** Mark measured runs on an already placed line, clipping the last run at a truncation. */
export function markRuns(
  mark: StyleCells,
  x: number,
  y: number,
  runs: readonly Run[],
  room = Infinity,
  {
    base = 0,
    style,
    title = false,
  }: { base?: number; style?: CheckedStyle | undefined; title?: boolean } = {}
): void {
  let used = 0;
  let previous: { bits: number; owner: Omit<StyledTextRun, 'text'> } | undefined;
  const widths = runCellWidths(runs);
  for (const [i, run] of runs.entries()) {
    const width = Math.min(room - used, widths[i]!);
    const bits = base | run.style;
    if (previous?.bits !== bits) previous = { bits, owner: ownerFor('label', style, bits) };
    if (width > 0) mark(x + used, y, width, previous.owner);
    used += width;
    // The title tokenizer ends each break opportunity at its own U+200B (D646).
    if (title && run.text.endsWith('\u200b')) mark(x + used, y, 0, previous.owner);
    if (used >= room) break;
  }
}

const unsupportedEmphasis = Style.Sub | Style.Sup | Style.Strike | Style.Underline;
const terminalEmphasis = Style.Bold | Style.Italic;

function hasBits(label: MeasuredLabel | undefined, bits: number): boolean {
  return label?.lines.some((line) => line.some((run) => (run.style & bits) !== 0)) ?? false;
}

/** Plain callers keep their historical emphasis warning. Styled callers retain bold and italic. */
export function losesEmphasis(label: MeasuredLabel | undefined, styled: boolean): boolean {
  return hasBits(label, styled ? unsupportedEmphasis : terminalEmphasis);
}

/** Formatting omitted from a measured label in the selected output. Monospace is native to both. */
export function losesLabelStyle(label: MeasuredLabel | undefined, styled: boolean): boolean {
  return hasBits(label, unsupportedEmphasis | (styled ? 0 : terminalEmphasis));
}

/** Join the label's lines as one trimmed row, preserving style through whitespace handling. */
export function flatRuns(lines: MeasuredLabel['lines'], collapse: boolean): Run[] {
  const tokens = lines.flatMap((line, index) => {
    const parts = line.flatMap((run) =>
      (run.text.match(/\s+|\S+/gu) ?? []).map((text) => ({ text, style: run.style }))
    );
    if (index) parts.unshift({ text: ' ', style: 0 });
    return parts;
  });
  const first = tokens.findIndex((run) => run.text.trim() !== '');
  if (first < 0) return [];
  let end = tokens.length;
  while (tokens[end - 1]!.text.trim() === '') end--;
  const trimmed = tokens.slice(first, end);
  if (!collapse) return trimmed;
  const out: Run[] = [];
  for (const run of trimmed) {
    if (run.text.trim() !== '') out.push(run);
    else if (out.at(-1)?.text !== ' ') out.push({ text: ' ', style: run.style });
  }
  return out;
}

/** Match wrapped source words to their measured runs before applying display widths. */
export function titleMarker(
  mark: StyleCells | undefined,
  label: MeasuredLabel | undefined,
  top: number,
  style?: CheckedStyle
): TitleMarker | undefined {
  if (!mark || !label) return undefined;
  const tokens = flatRuns(label.lines, false).flatMap((run) =>
    run.text.split(/(?<=\u200b)/u).map((text) => ({ ...run, text }))
  );
  let next = 0;
  function take(piece: string): Run[] {
    // wrapTitle keeps one ordinary space from a gap, with the first source space's style.
    if (piece === ' ' && tokens[next]?.text.trim() === '')
      return [{ text: piece, style: tokens[next++]!.style }];
    if (piece.trim()) while (next < tokens.length && !tokens[next]!.text.trim()) next++;
    const out: Run[] = [];
    let length = 0;
    while (length < piece.length && tokens[next] && piece.startsWith(tokens[next]!.text, length)) {
      const token = tokens[next++]!;
      out.push(token);
      length += token.text.length;
    }
    if (length < piece.length) out.push({ text: piece.slice(length), style: 0 });
    return out;
  }
  return (line: string, left: number, row: number): void => {
    if (left) mark(0, top + row, left, { role: 'label' });
    const pieces = line.match(/\s+|\S+/gu) ?? [];
    markRuns(mark, left, top + row, pieces.flatMap(take), Infinity, { title: true, style });
  };
}
