import type { EmbeddedText } from '@mermaid-js/core';
import type { MeasuredLabel } from '@mermaid-js/core/text';
import {
  armOf,
  cellWidth,
  drawBox,
  drawText,
  DOWN,
  glyphFor,
  LEFT,
  RIGHT,
  UP,
  type Canvas,
  type CellRect,
  type GlyphSet,
} from '@mermaid-js/core/ascii';
import type { LabelWriter } from './graph.ts';

import type { CheckedStyle } from '@mermaid-js/core/svg';

export interface BlockView {
  readonly style?: CheckedStyle | undefined;
  readonly label: MeasuredLabel;
  readonly embedText?: EmbeddedText | undefined;
  readonly fold?: { readonly label?: MeasuredLabel | undefined } | undefined;
}

function writeEmbedded(canvas: Canvas, inner: EmbeddedText, x: number, y: number): void {
  inner.styledRows?.forEach((row, i) => {
    let col = x;
    for (const { text, ...metadata } of row) {
      const width = cellWidth(text);
      canvas.ownership?.mark(col, y + i, width, metadata);
      col += width;
    }
  });
}

/**
 * An embedded diagram block (ADR-15) drawn as text: its frame, the title rows and a divider
 * under them when it has a title, and the inner diagram's text centred in the rest (a grown
 * box keeps it centred, D140). The inner text is copied as it is, not merged with the frame.
 */
export function drawBlock(
  canvas: Canvas,
  glyphs: GlyphSet,
  n: BlockView,
  r: CellRect,
  write: LabelWriter
): void {
  const inner = n.embedText!;
  drawBox(canvas, glyphs, r);
  let top = r.y + 1;
  if (n.label.width > 0) {
    write(canvas, n.label, r.x + 1, top, r.width - 2, n.style);
    top += n.label.lines.length;
    const right = r.x + r.width - 1;
    for (let x = r.x + 1; x < right; x++) canvas.set(x, top, glyphs.solid.h);
    canvas.set(r.x, top, glyphFor(armOf(UP, 1) | armOf(DOWN, 1) | armOf(RIGHT, 1), glyphs)!);
    canvas.set(right, top, glyphFor(armOf(UP, 1) | armOf(DOWN, 1) | armOf(LEFT, 1), glyphs)!);
    top += 1;
  }
  const rows = r.y + r.height - 1 - top;
  const x = r.x + Math.floor((r.width - inner.columns) / 2);
  const y = top + Math.floor((rows - inner.rows) / 2);
  drawText(canvas, x, y, inner.text);
  writeEmbedded(canvas, inner, x, y);
}

/**
 * A folded block (#670) drawn as text: a box like a folded subgraph's (`+` in its top-left
 * corner) with the title, a dotted divider, and the inner type centred under it.
 */
export function drawFolded(
  canvas: Canvas,
  glyphs: GlyphSet,
  n: BlockView,
  r: CellRect,
  write: LabelWriter
): void {
  const type = n.fold!.label!;
  drawBox(canvas, glyphs, r, { marker: '+' });
  const right = r.x + r.width - 1;
  const rows = n.label.lines.length;
  // The padding rows go above the title and below the type.
  const top = r.y + Math.floor((r.height - rows - 2) / 2);
  write(canvas, n.label, r.x + 1, top, r.width - 2, n.style);
  const divider = top + rows;
  for (let x = r.x + 1; x < right; x++) canvas.set(x, divider, glyphs.dotted.h);
  canvas.set(r.x, divider, glyphFor(armOf(UP, 1) | armOf(DOWN, 1) | armOf(RIGHT, 1), glyphs)!);
  canvas.set(right, divider, glyphFor(armOf(UP, 1) | armOf(DOWN, 1) | armOf(LEFT, 1), glyphs)!);
  write(canvas, type, r.x + 1, divider + 1, r.width - 2, n.style);
}
