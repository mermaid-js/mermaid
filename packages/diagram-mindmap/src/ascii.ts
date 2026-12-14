import type { TextRenderContext } from '@mermaid-js/core';
import { asciiOptions, cellWidth } from '@mermaid-js/core/ascii';
import { droppedFeatures, emphasised, textOf } from '@mermaid-js/shared/ascii';
import { outlineRows } from '@mermaid-js/shared/ascii/outline';
import type { MindmapLayout } from './layout/layout.ts';
import type { MindmapModel } from './model.ts';

function warnAboutDecorations(
  model: MindmapModel,
  layout: MindmapLayout,
  ctx: TextRenderContext
): void {
  const dropped = droppedFeatures(
    { style: 'node classes', icon: 'node icons', emphasis: 'bold and italic label text' },
    {}
  );
  const shapes = new Set<string>();
  const shaped: string[] = [];
  for (const [i, node] of model.nodes.entries()) {
    if (node.shape !== 'default') {
      shapes.add(node.shape);
      shaped.push(node.ast);
    }
    if (node.classes.length) dropped.add('style', node.ast);
    if (node.icon?.text.trim()) dropped.add('icon', node.ast);
    if (emphasised(layout.mindmap.nodes[i]!.label)) dropped.add('emphasis', node.ast);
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
  function draw(narrow: boolean): string[] {
    const lines: string[] = [];
    for (const row of outlineRows(roots, (i) => model.nodes[i]!.children, charset, narrow)) {
      if (padding === 'roomy' && lines.length) lines.push(row.above.trimEnd());
      const label = layout.mindmap.nodes[row.node]!.label;
      for (let i = 0; i < Math.max(1, label.lines.length); i++) {
        const prefix = i === 0 ? row.prefix : row.continuation;
        const text = textOf(label, i);
        const shown = charset === 'ascii' && label.left ? text.replace(/^(\s*)[•◦]/u, '$1-') : text;
        lines.push((prefix + ' '.repeat(label.indents[i] ?? 0) + shown).trimEnd());
      }
    }
    return lines;
  }
  warnAboutDecorations(model, layout, ctx);
  const lines = draw(false);
  return (
    maxWidth !== undefined && lines.some((line) => cellWidth(line) > maxWidth) ? draw(true) : lines
  ).join('\n');
}
