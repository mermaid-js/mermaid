import type { TextRenderContext } from '@mermaid-js/core';
import type { CheckedStyle } from '@mermaid-js/core/svg';
import type { ClassModel, ClassNode } from '../parser/model.ts';
import type { ClassSimpleStmt } from '../parser/ast.ts';
import { droppedFeatures, type DroppedFeatures } from '@mermaid-js/shared/ascii';
import { partiallyStyled } from '@mermaid-js/shared/ascii/styles';

function nodeDrops(
  node: ClassNode,
  dropped: DroppedFeatures<'link' | 'emphasis' | 'style' | 'accessibility'>,
  styled: boolean
): void {
  if (node.link || node.tooltip || node.haveCallback) dropped.add('link', node.ast);
  for (const member of [...node.attributes, ...node.methods])
    if (member.classifier === '$' || (!styled && member.classifier === '*'))
      dropped.add('emphasis', member.ast);
}

function addPartialStatements(
  ctx: TextRenderContext,
  partial: ReadonlySet<string>,
  dropped: DroppedFeatures<'link' | 'emphasis' | 'style' | 'accessibility'>
): void {
  if (!partial.size) return;
  for (const statement of ctx.ast?.children ?? []) {
    if (!['Style', 'ClassDef', 'CssClass'].includes(statement.type)) continue;
    if ((statement as ClassSimpleStmt).refs.some((ref) => partial.has(ref)))
      dropped.add('style', statement.id);
  }
}

export function reportDrops(
  model: ClassModel,
  ctx: TextRenderContext,
  styleOf?: (node: ClassNode) => CheckedStyle
): void {
  const dropped = droppedFeatures(
    {
      style: 'colours and styles',
      link: 'links, callbacks and tooltips',
      accessibility: 'accessibility metadata',
      emphasis: 'member emphasis',
    },
    {
      style: styleOf ? [] : ['Style', 'ClassDef', 'CssClass'],
      link: ['Click'],
      accessibility: ['AccTitle', 'AccDescr'],
    }
  );
  const partial = new Set<string>();
  for (const node of model.classes) {
    if (
      styleOf
        ? partiallyStyled(styleOf(node), false)
        : node.styles.length || node.classes.some((c) => c !== 'default')
    ) {
      dropped.add('style', node.ast);
      partial.add(node.id);
      for (const name of node.classes) partial.add(name);
    }
    nodeDrops(node, dropped, Boolean(styleOf));
  }
  if (styleOf) addPartialStatements(ctx, partial, dropped);
  for (const warning of dropped.warnings(ctx.ast)) ctx.warn(warning);
}
