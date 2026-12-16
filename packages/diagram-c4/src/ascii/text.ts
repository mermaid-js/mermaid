import { cellWidth, drawText, graphemes, type Canvas } from '@mermaid-js/core/ascii';
import type { CheckedStyle } from '@mermaid-js/core/svg';
import { markRuns, type Run } from '@mermaid-js/shared/ascii/styles';
import type { Cell } from './grid.ts';

export interface LabelPen {
  canvas: Canvas;
  ellipsis: string;
}

/**
 * `text` in at most `width` cells: cut with `ellipsis` when it is wider, or when `force` (the
 * last of the lines that fit, more following).
 */
export function cut(text: string, width: number, ellipsis: string, force = false): string {
  if (width <= 0) return '';
  if (!force && cellWidth(text) <= width) return text;
  const ellipsisWidth = cellWidth(ellipsis);
  const room = ellipsisWidth <= width ? width - ellipsisWidth : width;
  let out = '';
  let w = 0;
  for (const g of graphemes(text)) {
    if (w + g.width > room) break;
    out += g.text;
    w += g.width;
  }
  return ellipsisWidth <= width ? out.trimEnd() + ellipsis : out;
}

/** `lines` cut to `rows`, the last one shown with `ellipsis` when some are left out. */
export function fit(
  lines: readonly string[],
  rows: number,
  width: number,
  ellipsis: string
): string[] {
  if (lines.length <= rows) return [...lines];
  const kept = lines.slice(0, Math.max(0, rows));
  if (kept.length > 0) kept[kept.length - 1] = cut(kept[kept.length - 1]!, width, ellipsis, true);
  return kept;
}

/** A text written from a cell, one row. */
export interface Written {
  readonly x: number;
  readonly y: number;
  readonly text: string;
  readonly runs?: readonly Run[] | undefined;
  readonly inset?: number;
}

/** Map a visible slice of one source line to its measured runs, leaving any added ellipsis unstyled. */
function markText(
  pen: LabelPen,
  { x, y }: Cell,
  runs: readonly Run[],
  { start, raw, shown }: { start: number; raw: string; shown: string },
  style?: CheckedStyle
): void {
  const owners = pen.canvas.ownership;
  if (!owners) return;
  const visible = raw.startsWith(shown) ? shown : shown.slice(0, -pen.ellipsis.length);
  const fragments: Run[] = [];
  let at = 0;
  for (const run of runs) {
    const lo = Math.max(0, start - at),
      hi = Math.min(run.text.length, start + visible.length - at);
    if (lo < hi) fragments.push({ text: run.text.slice(lo, hi), style: run.style });
    at += run.text.length;
  }
  markRuns(owners.mark.bind(owners), x, y, fragments, Infinity, { style });
}

export type WordSpan = (
  row: number,
  col: number,
  line: number,
  start: number,
  shown: string
) => void;

export function wrapped(
  lines: readonly string[],
  width: number,
  ellipsis: string,
  wordSpan?: WordSpan
): string[] {
  const out: string[] = [];
  function append(line: string, index: number): void {
    let row = '';
    for (const match of line.matchAll(/\S+/gu)) {
      const word = match[0];
      const next = row ? row + ' ' + word : word;
      if (cellWidth(next) > width) {
        if (row) out.push(row);
        row = cut(word, width, ellipsis);
        wordSpan?.(out.length, 0, index, match.index, row);
        continue;
      }
      wordSpan?.(out.length, row ? cellWidth(row) + 1 : 0, index, match.index, word);
      row = next;
    }
    out.push(row);
  }
  lines.forEach(append);
  return out;
}

export function writePlaced(pen: LabelPen, labels: readonly Written[], style?: CheckedStyle): void {
  for (const t of labels) {
    drawText(pen.canvas, t.x, t.y, t.text);
    if (pen.canvas.ownership && t.runs) {
      const inset = t.inset ?? 0;
      const shown = inset ? t.text.slice(inset, -inset) : t.text;
      markText(
        pen,
        { x: t.x + inset, y: t.y },
        t.runs,
        { start: 0, raw: t.runs.map((r) => r.text).join(''), shown },
        style
      );
    }
  }
}

export function markRelation(
  pen: LabelPen,
  source: readonly (readonly Run[])[],
  text: readonly string[],
  {
    lines,
    at,
    width,
    wrappedAt,
  }: { lines: readonly string[]; at: Cell; width: number; wrappedAt?: number | undefined },
  style?: CheckedStyle
): void {
  const write = (row: number, col: number, index: number, start: number, shown: string) => {
    const raw = text[index]!.slice(start);
    const x = at.x + 1 + Math.floor((width - 2 - cellWidth(lines[row]!)) / 2) + col;
    markText(pen, { x, y: at.y + row }, source[index]!, { start, raw, shown }, style);
  };
  if (wrappedAt !== undefined) wrapped(text, wrappedAt, pen.ellipsis, write);
  else lines.forEach((shown, i) => write(i, 0, i, 0, shown));
}
