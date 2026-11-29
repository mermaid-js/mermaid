/**
 * Draws a JSON layout in cells onto the text grid (#1532, DESIGN §6.3, D76): each box a frame
 * with its header and a rule under it, then one line per row, keys and values in two aligned
 * columns; and each edge from its row's port on the frame's side to its child's header (see
 * `route.ts`), with a tee where it leaves the frame and where it enters. There are no colours,
 * so `classDef`, `class` and `style` have no effect (D800).
 */
import {
  armOf,
  Canvas,
  drawBox,
  drawText,
  glyphFor,
  INTO,
  LEFT,
  RIGHT,
  type CellRect,
  type GlyphSet,
} from '@mermaid-js/core/ascii';
import type { MeasuredLabel } from '@mermaid-js/core/text';
import { cellsOf, drawLineCells, finish, tee } from '@mermaid-js/shared/ascii';
import type { BoxView, JsonPrepared, RowView } from '../layout/layout.ts';
import type { CellDrawing } from './route.ts';

const textOf = (label: MeasuredLabel): string => (label.lines[0] ?? []).map((r) => r.text).join('');

/** The rule under a header, its ends merged into the frame's sides (`├───┤`). */
function rule(canvas: Canvas, glyphs: GlyphSet, r: CellRect, y: number): void {
  const right = r.x + r.width - 1;
  for (let x = r.x; x <= right; x++) {
    const arms = (x > r.x ? armOf(LEFT, 1) : 0) | (x < right ? armOf(RIGHT, 1) : 0);
    canvas.draw(x, y, glyphFor(arms, glyphs)!);
  }
}

/**
 * A row: its key in the key column and its value in the value column. A folded row (#1527)
 * will draw its marker here, before the summary.
 */
function drawRow(canvas: Canvas, view: BoxView, row: RowView, r: CellRect): void {
  const y = r.y + row.y;
  if (row.key) drawText(canvas, r.x + view.keyX, y, textOf(row.key));
  drawText(canvas, r.x + view.valueX, y, textOf(row.value));
}

function drawJsonBox(canvas: Canvas, glyphs: GlyphSet, view: BoxView, r: CellRect): void {
  drawBox(canvas, glyphs, r);
  if (view.header) {
    drawText(canvas, r.x + view.keyX, r.y + 1, textOf(view.header));
    rule(canvas, glyphs, r, r.y + view.headerHeight - 1);
  }
  for (const row of view.rows) drawRow(canvas, view, row, r);
}

/** Draws the boxes and the routes; returns the text without its empty margin. */
export function drawJson(
  json: JsonPrepared,
  { rects, routes }: CellDrawing,
  glyphs: GlyphSet
): string {
  const canvas = new Canvas();
  const ends: { cell: { x: number; y: number }; into: (typeof INTO)[keyof typeof INTO] }[] = [];
  for (const route of routes.values()) {
    const cells = cellsOf(route.points);
    if (cells.length === 0) continue;
    const into = { source: INTO[route.source], target: INTO[route.target] };
    drawLineCells(canvas, glyphs, cells, into.source, into.target);
    ends.push({ cell: cells[0]!, into: into.source });
    ends.push({ cell: cells[cells.length - 1]!, into: into.target });
  }
  for (const view of json.boxes) {
    const r = rects.get(view.id);
    if (r) drawJsonBox(canvas, glyphs, view, r);
  }
  for (const end of ends) tee(canvas, glyphs.tee, glyphs.name === 'unicode', end);
  // The root's header is the front-matter title (D793): it is not printed again above.
  return finish(canvas, undefined);
}
