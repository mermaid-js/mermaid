import type { EmbeddedText, StyledTextRun, TextRole } from '@mermaid-js/core';
import { cellWidth, type Canvas, type CellRect, type GlyphSet } from '@mermaid-js/core/ascii';
import type { AstNode } from '@mermaid-js/core/parser-kit';
import type { FlowSimpleStmt } from '../parser/ast.ts';
import type { CheckedStyle } from '@mermaid-js/core/svg';
import { Style } from '@mermaid-js/core/text';
import { parseColor } from '@mermaid-js/core/theme';
import { listWriter, type LabelWriter } from '@mermaid-js/shared/ascii';
import type { NodeView, Prepared } from '../render/prepare.ts';

const color = (value: unknown) =>
  typeof value === 'string' && parseColor(value) ? value : undefined;

export function ownerFor(
  role: TextRole,
  checked?: CheckedStyle,
  bits = 0
): Omit<StyledTextRun, 'text'> {
  const label = role === 'label';
  const foreground = color(label ? checked?.text.fill : checked?.shape.stroke);
  const background = role === 'fill' || label ? color(checked?.shape.fill) : undefined;
  const bold = label && Boolean(bits & Style.Bold);
  const italic = label && Boolean(bits & Style.Italic);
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

export function partiallyStyled(checked: CheckedStyle, edge: boolean): boolean {
  return (
    Object.entries(checked.shape).some(
      ([key, value]) => (key !== 'stroke' && (edge || key !== 'fill')) || !color(value)
    ) ||
    Object.entries(checked.text).some(([key, value]) => {
      if (key === 'fill') return !color(value);
      return !(
        (key === 'font-weight' && ['bold', 'normal', '400', '700'].includes(String(value))) ||
        (key === 'font-style' && ['italic', 'normal'].includes(String(value)))
      );
    })
  );
}

export function boxOwnership(canvas: Canvas, node: NodeView, rect: CellRect): void {
  const owners = canvas.ownership;
  if (!owners) return;
  const fill = ownerFor('fill', node.style);
  for (let y = rect.y + 1; y < rect.y + rect.height - 1; y++)
    owners.mark(rect.x + 1, y, rect.width - 2, fill);
  owners.owner = ownerFor('border', node.style);
}

export function labelWriter(flow: Prepared, glyphs: GlyphSet): LabelWriter {
  const write = listWriter(glyphs);
  const styles = new Map(
    [...flow.nodes, ...flow.groups, ...flow.edges].map((view) => [view.label, view.style])
  );
  return (canvas, label, x, y, width) => {
    write(canvas, label, x, y, width);
    const style = styles.get(label);
    label.lines.forEach((runs, i) => {
      let col = label.left
        ? x + Math.floor((width - label.width) / 2) + (label.indents[i] ?? 0)
        : x + Math.floor((width - (label.widths[i] ?? 0)) / 2);
      for (const run of runs) {
        const cells = cellWidth(run.text);
        canvas.ownership?.mark(col, y + i, cells, ownerFor('label', style, run.style));
        col += cells;
      }
    });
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
