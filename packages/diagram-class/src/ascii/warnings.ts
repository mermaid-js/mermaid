import type { TextRenderContext, Warning } from '@mermaid-js/core';
import type { CheckedStyle } from '@mermaid-js/core/svg';
import type { ClassModel, ClassNode } from '../parser/model.ts';
import { styleSources } from '@mermaid-js/shared/ascii/style-sources';
import { droppedFeatures, type DroppedFeatures } from '@mermaid-js/shared/ascii';
import type { ClassBoxView, ClassPrepared } from '../layout/prepare.ts';
import { losesLabelStyle } from '@mermaid-js/shared/ascii/styles';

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

function boxLabelDrops(box: ClassBoxView, styled: boolean, add: (id?: string) => void): void {
  if ([box.name, box.annotation].some((row) => losesLabelStyle(row?.label, styled))) add(box.ast);
  for (const compartment of box.compartments)
    for (const row of compartment.rows) if (losesLabelStyle(row.label, styled)) add(row.ast);
}

function labelDrops(view: ClassPrepared, styled: boolean, add: (id?: string) => void): void {
  for (const box of view.boxes) boxLabelDrops(box, styled, add);
  for (const n of [...view.notes, ...view.groups, ...view.interfaces])
    if (losesLabelStyle(n.label, styled)) add(n.ast);
  for (const edge of view.edges)
    if (
      [edge.label, edge.startLabel, edge.endLabel].some((label) => losesLabelStyle(label, styled))
    )
      add(edge.ast);
}

export function warningsOf(
  model: ClassModel,
  view: ClassPrepared,
  ctx: TextRenderContext,
  styleOf: (node: ClassNode) => CheckedStyle
): Warning[] {
  const styled = Boolean(ctx.styleCells);
  const dropped = droppedFeatures(
    {
      style: 'colours and styles',
      link: 'links, callbacks and tooltips',
      accessibility: 'accessibility metadata',
      emphasis: 'support for some inline label styles',
    },
    {
      style: styled ? [] : ['Style', 'ClassDef', 'CssClass'],
      link: ['Click'],
      accessibility: ['AccTitle', 'AccDescr'],
    }
  );
  const sources = styled ? styleSources(ctx.ast, 'append') : undefined;
  for (const node of model.classes) {
    const checked = styleOf(node);
    if (sources) {
      for (const id of sources(node.ast, node.id, node.classes, checked)) dropped.add('style', id);
    } else if (node.styles.length || node.classes.some((c) => c !== 'default')) {
      dropped.add('style', node.ast);
    }
    nodeDrops(node, dropped, styled);
  }
  labelDrops(view, styled, (id) => dropped.add('emphasis', id));
  return dropped.warnings(ctx.ast);
}
