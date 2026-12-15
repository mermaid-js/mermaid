import {
  losesEmphasis,
  markRuns,
  titleMarker,
  type StyleCells,
} from '@mermaid-js/shared/ascii/styles';
import type { TextRenderContext } from '@mermaid-js/core';
import { Style, type MeasuredLabel } from '@mermaid-js/core/text';
import { asciiOptions, CellBudget, cellWidth } from '@mermaid-js/core/ascii';
import { droppedFeatures, measureTextTitle, textHeading, textOf } from '@mermaid-js/shared/ascii';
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
  const retained = Style.Mono | (ctx.styleCells ? Style.Bold | Style.Italic : 0);
  if (title?.lines.some((line) => line.some((run) => (run.style & ~retained) !== 0)))
    dropped.add('emphasis');
  const shapes = new Set<string>();
  const shaped: string[] = [];
  for (const [i, node] of model.nodes.entries()) {
    if (node.shape !== 'default') {
      shapes.add(node.shape);
      shaped.push(node.ast);
    }
    if (node.classes.length) dropped.add('style', node.ast);
    if (node.icon?.text.trim()) dropped.add('icon', node.ast);
    if (losesEmphasis(layout.mindmap.nodes[i]!.label, Boolean(ctx.styleCells)))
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
  function appendLabel(
    row: { node: number; prefix: string; continuation: string },
    lines: string[],
    mark?: StyleCells
  ) {
    const label = layout.mindmap.nodes[row.node]!.label;
    for (let i = 0; i < Math.max(1, label.lines.length); i++) {
      const prefix = i === 0 ? row.prefix : row.continuation;
      const indent = Math.trunc(label.indents[i] ?? 0);
      const text = textOf(label, i);
      budget.reserve(Math.max(1, prefix.length + indent + cellWidth(text)));
      const shown = charset === 'ascii' && label.left ? text.replace(/^(\s*)[•◦]/u, '$1-') : text;
      if (mark) {
        mark(0, lines.length, prefix.length, { role: 'connector' });
        markRuns(mark, prefix.length + indent, lines.length, label.lines[i] ?? []);
      }
      lines.push((prefix + ' '.repeat(indent) + shown).trimEnd());
    }
  }
  function draw(narrow: boolean, mark?: StyleCells): string[] {
    const lines: string[] = [];
    for (const row of outlineRows(roots, (i) => model.nodes[i]!.children, charset, narrow)) {
      if (padding === 'roomy' && lines.length) {
        budget.reserve(Math.max(1, row.above.length));
        mark?.(0, lines.length, row.above.length, { role: 'connector' });
        lines.push(row.above.trimEnd());
      }
      appendLabel(row, lines, mark);
    }
    return lines;
  }
  const title = measureTextTitle(ctx.title, ctx);
  warnAboutDecorations(model, layout, ctx, title);
  if (maxWidth === undefined && !ctx.title) return draw(false, ctx.styleCells).join('\n');
  const wide = draw(false);
  const narrow = maxWidth !== undefined && wide.some((line) => cellWidth(line) > maxWidth);
  const lines = narrow ? draw(true) : wide;
  const mark = ctx.styleCells;
  const heading = textHeading(title, lines, maxWidth, titleMarker(mark, title, 0), budget);
  if (mark) draw(narrow, (x, y, width, owner) => mark(x, y + heading.length, width, owner));
  return [...heading, ...lines].join('\n');
}
