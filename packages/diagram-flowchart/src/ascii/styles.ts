import type { EmbeddedText } from '@mermaid-js/core';
import { cellWidth, type Canvas, type GlyphSet } from '@mermaid-js/core/ascii';
import type { AstNode } from '@mermaid-js/core/parser-kit';
import type { FlowSimpleStmt } from '../parser/ast.ts';
import { labelOwnership } from '@mermaid-js/shared/ascii/styles';
import { listWriter, type LabelWriter } from '@mermaid-js/shared/ascii';
import type { Prepared } from '../render/prepare.ts';

export function labelWriter(flow: Prepared, glyphs: GlyphSet): LabelWriter {
  const write = listWriter(glyphs);
  const styles = new Map(
    [...flow.nodes, ...flow.groups, ...flow.edges].map((view) => [view.label, view.style])
  );
  return (canvas, label, x, y, width) => {
    write(canvas, label, x, y, width);
    const style = styles.get(label);
    labelOwnership(canvas, label, x, y, width, { style });
  };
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
  const names = new Set(vertices.map((v) => v.id));
  const classes = new Set(vertices.flatMap((v) => v.classes));
  const edge = flow.edges.some((e) => dropped.has(e.edge.ast));
  const ids: string[] = [];
  function visit(node: AstNode): void {
    const refs = (node as Partial<FlowSimpleStmt>).refs ?? [];
    if (
      (node.type === 'ClassDef' && refs.some((id) => classes.has(id))) ||
      (['Class', 'Style'].includes(node.type) && refs.some((id) => names.has(id))) ||
      (node.type === 'LinkStyle' && edge)
    )
      ids.push(node.id);
    node.children?.forEach(visit);
  }
  if (ast) visit(ast);
  return ids;
}
