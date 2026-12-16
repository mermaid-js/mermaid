import type { TextRenderContext } from '@mermaid-js/core';
/**
 * Draws a JSON layout in cells onto the text grid (#1532, DESIGN §6.3, D76): each box a frame
 * with its header and a rule under it, then one line per row, keys and values in two aligned
 * columns; and each edge from its row's port on the frame's side to its child's header (see
 * `route.ts`), with a tee where it leaves the frame and where it enters. There are no colours,
 * so `classDef`, `class` and `style` have no effect (D842).
 */
import {
  Canvas,
  drawBox,
  drawText,
  INTO,
  type CellRect,
  type GlyphSet,
} from '@mermaid-js/core/ascii';
import { boxOwnership, ownerFor } from '@mermaid-js/shared/ascii/styles';
import { cellsOf, drawLineCells, drawRule, finish, tee, textOf } from '@mermaid-js/shared/ascii';
import type { BoxView, JsonPrepared, RowView } from '../layout/layout.ts';
import { FOLD_MARKER } from '../layout/metrics.ts';
import { middle, type CellDrawing } from './route.ts';

/**
 * A row: its value's lines in the value column, and its key in the key column on the row's
 * middle line, where its port is (`route.ts`), as SVG centres both. A folded row (#1527) draws
 * its marker, `+`, before the summary, in the room the cell table leaves for it.
 */
function drawRow(canvas: Canvas, view: BoxView, row: RowView, r: CellRect): void {
  const y = r.y + row.y;
  rowOwnership(canvas, view, row, r, y);
  if (row.key) drawText(canvas, r.x + view.keyX, y + middle(row), textOf(row.key));
  if (row.row.folded) drawText(canvas, r.x + view.valueX, y + middle(row), FOLD_MARKER.trimEnd());
  row.value.lines.forEach((_, i) =>
    drawText(canvas, r.x + view.valueX + row.offset, y + i, textOf(row.value, i))
  );
}

/** A scalar row shares its frame's left and right sides. */
function rowOwnership(
  canvas: Canvas,
  view: BoxView,
  row: RowView,
  rect: CellRect,
  y: number
): void {
  const owners = canvas.ownership;
  if (!owners) return;
  const style = row.style;
  const labelStyle = style
    ? { text: style.text, shape: { ...view.style?.shape, ...style.shape } }
    : view.style;
  owners.label = ownerFor('label', labelStyle);
  if (!style) return;
  const border = ownerFor('border', style);
  const fill = ownerFor('fill', style);
  for (let i = 0; i < row.height; i++) {
    if (style.shape.stroke) {
      owners.mark(rect.x, y + i, 1, border);
      owners.mark(rect.x + rect.width - 1, y + i, 1, border);
    }
    if (style.shape.fill) owners.mark(rect.x + 1, y + i, rect.width - 2, fill);
  }
}

function drawJsonBox(canvas: Canvas, glyphs: GlyphSet, view: BoxView, r: CellRect): void {
  boxOwnership(canvas, view.style, r);
  if (canvas.ownership) canvas.ownership.label = ownerFor('label', view.style);
  drawBox(canvas, glyphs, r);
  if (view.header) {
    // A stub (D834) is its header after the folded marker, and no rule under it.
    const stub = view.box.stub === true;
    if (stub) drawText(canvas, r.x + view.keyX, r.y + 1, FOLD_MARKER.trimEnd());
    drawText(
      canvas,
      r.x + view.keyX + (stub ? FOLD_MARKER.length : 0),
      r.y + 1,
      textOf(view.header)
    );
    if (!stub) drawRule(canvas, glyphs, r, r.y + view.headerHeight - 1);
  }
  for (const row of view.rows) drawRow(canvas, view, row, r);
}

/** Draws the boxes and the routes; returns the text without its empty margin. */
export function drawJson(
  json: JsonPrepared,
  { rects, routes }: CellDrawing,
  glyphs: GlyphSet,
  ctx: TextRenderContext
): string {
  const canvas = new Canvas(0, 0, ctx.styleCells, ctx.limits.maxLayoutWork);
  const ends: { cell: { x: number; y: number }; into: (typeof INTO)[keyof typeof INTO] }[] = [];
  if (canvas.ownership) canvas.ownership.owner = { role: 'connector' };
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
  if (canvas.ownership) canvas.ownership.owner = { role: 'connector' };
  for (const end of ends) tee(canvas, glyphs.tee, glyphs.name === 'unicode', end);
  // The root's header is the front-matter title (D793): it is not printed again above.
  return finish(canvas, undefined);
}
