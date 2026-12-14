import type { EmbeddedText } from '@mermaid-js/core';
import { cellWidth, type Canvas, type GlyphSet } from '@mermaid-js/core/ascii';
import type { AstNode } from '@mermaid-js/core/parser-kit';
import { styledWriter, styleStatementIds } from '@mermaid-js/shared/ascii/styled-graph';
import { listWriter, type LabelWriter } from '@mermaid-js/shared/ascii';
import type { Prepared } from '../render/prepare.ts';

export function labelWriter(glyphs: GlyphSet): LabelWriter {
  return styledWriter(listWriter(glyphs));
}

export function writeEmbedded(canvas: Canvas, inner: EmbeddedText, x: number, y: number): void {
  inner.styledRows?.forEach((row, i) => {
    let col = x;
    for (const { text, ...metadata } of row) {
      const width = cellWidth(text);
      canvas.ownership?.mark(col, y + i, width, metadata);
      col += width;
    }
  });
}

/** Restrict statement IDs in a partial drop to affected vertices, classes and links. */
export function droppedStatements(
  flow: Prepared,
  dropped: ReadonlySet<string>,
  ast?: AstNode
): string[] {
  const vertices = [...flow.nodes, ...flow.groups].filter((v) => dropped.has(v.ast));
  return styleStatementIds(
    vertices,
    flow.edges.some((e) => dropped.has(e.edge.ast)),
    ast
  );
}
