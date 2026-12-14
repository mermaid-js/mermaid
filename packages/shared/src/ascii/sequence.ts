import {
  armOf,
  glyphFor,
  LEFT,
  RIGHT,
  type Canvas,
  type CellRect,
  type Dir,
  type GlyphSet,
} from '@mermaid-js/core/ascii';
import type { Point } from '@mermaid-js/core/layout';
import { dirOf, drawLineCells } from './diagram.ts';

export type Cell = Readonly<Point>;

export const openHead = (d: Dir): string => (d === LEFT ? '(' : ')');

/** Draws a run of cells as one line; a one-cell run is a horizontal stroke. */
export function drawRun(
  canvas: Canvas,
  glyphs: GlyphSet,
  cells: readonly Cell[],
  dotted: boolean
): void {
  const last = cells.length - 1;
  const [intoSource, intoTarget] =
    last > 0 ? [dirOf(cells[1]!, cells[0]!), dirOf(cells[last - 1]!, cells[last]!)] : [LEFT, RIGHT];
  drawLineCells(canvas, glyphs, cells, intoSource, intoTarget, {
    dotted: dotted ? glyphs.dotted : undefined,
  });
}

/** A one-armed stub merged into the line glyph at a cell: a lifeline becomes a tee. */
export function stub(canvas: Canvas, glyphs: GlyphSet, x: number, y: number, d: Dir): void {
  if (canvas.get(x, y) === ' ') return;
  canvas.draw(x, y, glyphFor(armOf(d, 1), glyphs)!);
}

export const row = (x1: number, x2: number, y: number): Cell[] => {
  const out: Cell[] = [];
  const step = x2 >= x1 ? 1 : -1;
  for (let x = x1; x !== x2 + step; x += step) out.push({ x, y });
  return out;
};

export const column = (x: number, y1: number, y2: number): Cell[] => {
  const out: Cell[] = [];
  for (let y = y1; y <= y2; y++) out.push({ x, y });
  return out;
};

/** Clears a rectangle's cells to spaces (what a filled SVG shape hides). */
export function clear(canvas: Canvas, r: CellRect): void {
  for (let y = r.y; y < r.y + r.height; y++)
    for (let x = r.x; x < r.x + r.width; x++) canvas.set(x, y, ' ');
}
