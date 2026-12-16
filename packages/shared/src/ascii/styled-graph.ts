import { drawText, type Canvas, type CellRect, type GlyphSet } from '@mermaid-js/core/ascii';
import type { LayoutModel, Point } from '@mermaid-js/core/layout';
import type { AstNode } from '@mermaid-js/core/parser-kit';
import type { MeasuredLabel } from '@mermaid-js/core/text';
import { addsEmphasis } from '../svg/graph.ts';
import type { CheckedStyle } from '@mermaid-js/core/svg';
import { cellRect, styled, textOf } from './diagram.ts';
import { drawFrames, type LabelWriter, type Labelled } from './graph.ts';
import { boxOwnership, labelOwnership, losesEmphasis, partiallyStyled } from './styles.ts';

/** Report formatting lost on one flowchart or agentflow node, group or edge (D82). */
export function graphStyleDrops(
  view: { style: CheckedStyle; label: MeasuredLabel },
  id: string,
  edge: boolean,
  styledOutput: boolean,
  add: (feature: 'style' | 'emphasis', id: string) => void
): void {
  if (styledOutput ? partiallyStyled(view.style, edge) : styled(view.style)) add('style', id);
  if (losesEmphasis(view.label, true) || (!styledOutput && addsEmphasis(view.label, view.style)))
    add('emphasis', id);
}

/** Centre each measured line independently as ER and requirement labels do. */
export const writeCentred: LabelWriter = (canvas, label, x, y, width) => {
  label.lines.forEach((_, i) =>
    drawText(canvas, x + Math.floor((width - (label.widths[i] ?? 0)) / 2), y + i, textOf(label, i))
  );
};
/** Keep label ownership aligned with the writer's centering and list policy. */
export function styledWriter(write: LabelWriter, centerLines = false): LabelWriter {
  return (canvas, label, x, y, width, style) => {
    write(canvas, label, x, y, width);
    labelOwnership(canvas, label, x, y, width, { style, centerLines });
  };
}

/** Paint each group's own fill, frame and label before drawing its children. */
export function styledFrames(
  canvas: Canvas,
  glyphs: GlyphSet,
  groups: readonly Labelled[],
  layout: LayoutModel,
  write: LabelWriter,
  gapsOf?: (label: MeasuredLabel, at: CellRect) => readonly Point[]
): Point[] {
  return groups.flatMap((group) => {
    const box = layout.groups.get(group.id);
    if (box) boxOwnership(canvas, group.style, cellRect(box));
    return drawFrames(canvas, glyphs, [group], layout, write, gapsOf);
  });
}

export interface Target {
  readonly id: string;
  readonly classes: readonly string[];
}

/** Statement IDs responsible for a partial style drop, including nested groups. */
export function styleStatementIds(
  targets: readonly Target[],
  edge: boolean,
  ast?: AstNode
): string[] {
  const names = new Set(targets.map((v) => v.id));
  const classes = new Set(targets.flatMap((v) => v.classes));
  const ids: string[] = [];
  function visit(node: AstNode): void {
    const statement = node as AstNode & {
      refs?: string[];
      targets?: ({ text: string } | { name: string })[];
      name?: string;
      classNames?: { text: string }[];
    };
    const refs = statement.refs ?? (statement.name ? [statement.name] : []);
    if (
      (node.type === 'ClassDef' &&
        (statement.classNames?.map((n) => n.text) ?? refs).some((n) => classes.has(n))) ||
      (['Class', 'Style'].includes(node.type) &&
        (statement.targets?.map((n) => ('text' in n ? n.text : n.name)) ?? refs).some((n) =>
          names.has(n)
        )) ||
      (node.type === 'LinkStyle' && edge)
    )
      ids.push(node.id);
    node.children?.forEach(visit);
  }
  if (ast) visit(ast);
  return ids;
}
