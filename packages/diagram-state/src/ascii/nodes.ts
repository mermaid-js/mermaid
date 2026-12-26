import {
  drawBox,
  drawFrame,
  type Canvas,
  type CellRect,
  type GlyphSet,
} from '@mermaid-js/core/ascii';
import { drawBlock, drawFolded } from '@mermaid-js/shared/ascii/embed';
import { drawOwnedText } from '@mermaid-js/shared/ascii/labels';
import { boxOwnership, labelOwnership, ownerFor } from '@mermaid-js/shared/ascii/styles';
import {
  cellRect,
  drawRule,
  listWriter,
  writeBoxLabel,
  type LabelWriter,
} from '@mermaid-js/shared/ascii';
import type { StateNodeView, StatePrepared } from '../layout/index.ts';
import type { LayoutModel } from '@mermaid-js/core/layout';

export function labelWriter(state: StatePrepared, glyphs: GlyphSet, styled: boolean): LabelWriter {
  const write = listWriter(glyphs);
  if (!styled) return write;
  const styles = new Map(
    [...state.groups, ...state.nodes].flatMap((n) => [
      [n.label, n.style] as const,
      ...('rows' in n && n.rows ? [[n.rows, n.style] as const] : []),
    ])
  );
  return (canvas, label, x, y, width, style = styles.get(label)) => {
    write(canvas, label, x, y, width, style);
    labelOwnership(canvas, label, x, y, width, { style });
  };
}

function drawNode(c: Canvas, g: GlyphSet, n: StateNodeView, r: CellRect, write: LabelWriter): void {
  if (n.block === 'folded') return drawFolded(c, g, n, r, write);
  if (n.embedText) return drawBlock(c, g, n, r, write);
  if (n.shape === 'note') drawFrame(c, g.dotted, r);
  else drawBox(c, g, r);
  if (n.shape === 'start' || n.shape === 'end') {
    const symbol = n.shape === 'start' ? ['●', '*'] : ['◎', '@'];
    drawOwnedText(
      c,
      r.x + Math.floor(r.width / 2),
      r.y + Math.floor(r.height / 2),
      symbol[g.name === 'ascii' ? 1 : 0]!,
      ownerFor('label', n.style)
    );
    return;
  }
  if (n.rows) {
    const y = r.y + Math.floor((r.height - n.label.lines.length - 1 - n.rows.lines.length) / 2);
    write(c, n.label, r.x + 1, y, r.width - 2);
    const divider = y + n.label.lines.length;
    drawRule(c, g, r, divider);
    write(c, n.rows, r.x + 1, divider + 1, r.width - 2);
    return;
  }
  writeBoxLabel(c, n.label, r, write);
}

export function drawNodes(
  canvas: Canvas,
  glyphs: GlyphSet,
  views: StatePrepared,
  layout: LayoutModel,
  write: LabelWriter
): void {
  for (const n of views.nodes) {
    const box = layout.nodes.get(n.id);
    if (!box) continue;
    const rect = cellRect(box);
    boxOwnership(canvas, n.style, rect);
    drawNode(canvas, glyphs, n, rect, write);
  }
}
