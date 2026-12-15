import { losesLabelStyle, markRuns, titleMarker } from '@mermaid-js/shared/ascii/styles';
import type { TextRenderContext } from '@mermaid-js/core';
import type { MeasuredLabel } from '@mermaid-js/core/text';
import { asciiOptions, CellBudget, cellWidth } from '@mermaid-js/core/ascii';
import {
  droppedFeatures,
  centredTitleLines,
  measureTextTitle,
  textOf,
} from '@mermaid-js/shared/ascii';
import { outlineRows } from '@mermaid-js/shared/ascii/outline';
import { tree } from '@mermaid-js/core/layout/tree';
import { prepareMindmap } from './layout/prepare.ts';
import type { MindmapLayout } from './layout/layout.ts';
import type { MindmapModel } from './model.ts';

/** The cell graph keeps its tree geometry for postLayout, independently of SVG layout overrides. */
export function layoutCells(model: MindmapModel, ctx: TextRenderContext): MindmapLayout {
  const mindmap = prepareMindmap(model, ctx);
  return { ...tree(mindmap.graph), mindmap };
}

function warnAboutDecorations(
  model: MindmapModel,
  layout: MindmapLayout,
  ctx: TextRenderContext,
  title?: MeasuredLabel
): void {
  const dropped = droppedFeatures(
    { style: 'node classes', icon: 'node icons', emphasis: 'label formatting' },
    {}
  );
  if (losesLabelStyle(title, Boolean(ctx.styleCells))) dropped.add('emphasis');
  const shapes = new Set<string>();
  const shaped: string[] = [];
  for (const [i, node] of model.nodes.entries()) {
    if (node.shape !== 'default') {
      shapes.add(node.shape);
      shaped.push(node.ast);
    }
    if (node.classes.length) dropped.add('style', node.ast);
    if (node.icon?.text.trim()) dropped.add('icon', node.ast);
    if (losesLabelStyle(layout.mindmap.nodes[i]!.label, Boolean(ctx.styleCells)))
      dropped.add('emphasis', node.ast);
  }
  for (const warning of dropped.warnings(ctx.ast)) ctx.warn(warning);
  if (shaped.length)
    ctx.warn({
      code: 'ASCII_SHAPE',
      astIds: shaped,
      shapes: [...shapes],
      message: `The outline omits node shapes: ${[...shapes].join(', ')}.`,
    });
}

/** Draw each node under its own parent using the label resolved during layout. */
export function ascii(model: MindmapModel, layout: MindmapLayout, ctx: TextRenderContext): string {
  const { charset, padding, maxWidth } = asciiOptions(ctx.config);
  const roots = model.nodes.length ? [0] : [];
  const budget = new CellBudget(ctx.limits.maxLayoutWork);
  function* rows(narrow: boolean) {
    for (const row of outlineRows(roots, (i) => model.nodes[i]!.children, charset, narrow)) {
      if (padding === 'roomy' && row.above) {
        yield { prefix: row.above, indent: 0, text: '', runs: [] };
      }
      const label = layout.mindmap.nodes[row.node]!.label;
      for (let i = 0; i < Math.max(1, label.lines.length); i++) {
        const prefix = i === 0 ? row.prefix : row.continuation;
        const indent = Math.trunc(label.indents[i] ?? 0);
        const text = textOf(label, i);
        const shown = charset === 'ascii' && label.left ? text.replace(/^(\s*)[•◦]/u, '$1-') : text;
        yield { prefix, indent, text: shown, runs: label.lines[i] ?? [] };
      }
    }
  }
  function widthOf(narrow: boolean, stopAfter = Infinity): number {
    const probe = new CellBudget(ctx.limits.maxLayoutWork);
    let width = 0;
    for (const row of rows(narrow)) {
      // A width probe can still select compact connectors. Their cells are a lower bound on
      // either drawing, so charge that prefix until we know which one will be rendered.
      const prefixCells =
        narrow || maxWidth === undefined ? row.prefix.length : Math.ceil(row.prefix.length / 2);
      const textCells = cellWidth(row.text);
      probe.reserve(Math.max(1, prefixCells + row.indent + textCells));
      const shown = row.text.trimEnd();
      const cells = shown
        ? row.prefix.length + row.indent + (shown === row.text ? textCells : cellWidth(shown))
        : row.prefix.trimEnd().length;
      width = Math.max(width, cells);
      if (width > stopAfter) break;
    }
    return width;
  }
  const title = measureTextTitle(ctx.title, ctx);
  warnAboutDecorations(model, layout, ctx, title);
  const wide = maxWidth !== undefined || title ? widthOf(false, maxWidth) : 0;
  const narrow = maxWidth !== undefined && wide > maxWidth;
  const mark = ctx.styleCells;
  const lines = title
    ? centredTitleLines(
        title.lines.map((_, i) => textOf(title, i)).filter(Boolean),
        narrow ? widthOf(true) : wide,
        maxWidth,
        titleMarker(mark, title, 0),
        budget
      )
    : [];
  for (const { prefix, indent, text, runs } of rows(narrow)) {
    budget.reserve(Math.max(1, prefix.length + indent + cellWidth(text)));
    if (mark) {
      if (prefix.length) mark(0, lines.length, prefix.length, { role: 'connector' });
      markRuns(mark, prefix.length + indent, lines.length, runs);
    }
    lines.push((prefix + ' '.repeat(indent) + text).trimEnd());
  }
  return lines.join('\n');
}
