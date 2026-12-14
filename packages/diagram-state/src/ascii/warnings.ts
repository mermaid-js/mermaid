import type { TextRenderContext } from '@mermaid-js/core';
import type { AstNode } from '@mermaid-js/core/parser-kit';
import { droppedFeatures, emphasised, styled } from '@mermaid-js/shared/ascii';
import { partiallyStyled } from '@mermaid-js/shared/ascii/styles';
import type { StatePrepared } from '../layout/index.ts';
import type { StateModel } from '../parser/index.ts';
import type { StateSimpleStmt } from '../parser/ast.ts';

export function warningsOf(model: StateModel, state: StatePrepared, ctx: TextRenderContext): void {
  const dropped = droppedFeatures(
    {
      style: 'state styles',
      emphasis: 'label formatting',
      link: 'click actions and tooltips',
      accessibility: 'accTitle and accDescr',
    },
    { accessibility: ['AccTitle', 'AccDescr'] }
  );
  const names = new Set<string>();
  const classes = new Set<string>();
  for (const view of [...state.groups, ...state.nodes]) {
    if ('region' in view && view.region) continue;
    if (ctx.styleCells ? partiallyStyled(view.style, false) : styled(view.style)) {
      dropped.add('style', view.ast);
      names.add(view.id);
      for (const cls of view.state?.classes ?? []) classes.add(cls);
    }
    if (!ctx.styleCells && (emphasised(view.label) || ('rows' in view && emphasised(view.rows))))
      dropped.add('emphasis', view.ast);
  }
  for (const edge of state.edges)
    if (!ctx.styleCells && emphasised(edge.label)) dropped.add('emphasis', edge.ast);
  for (const link of model.links) dropped.add('link', link.ast);
  function visit(ast: AstNode): void {
    const refs = (ast as Partial<StateSimpleStmt>).refs ?? [];
    const ids = ast.type === 'ClassDef' ? classes : names;
    if (['ClassDef', 'Class', 'Style'].includes(ast.type) && refs.some((id) => ids.has(id)))
      dropped.add('style', ast.id);
    ast.children?.forEach(visit);
  }
  if (ctx.ast) visit(ctx.ast);
  for (const warning of dropped.warnings(ctx.ast)) ctx.warn(warning);
}
