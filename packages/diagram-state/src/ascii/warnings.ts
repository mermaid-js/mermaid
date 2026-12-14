import type { TextRenderContext } from '@mermaid-js/core';
import type { AstNode } from '@mermaid-js/core/parser-kit';
import { droppedFeatures, styled } from '@mermaid-js/shared/ascii';
import { losesEmphasis, partiallyStyled } from '@mermaid-js/shared/ascii/styles';
import type { StatePrepared } from '../layout/index.ts';
import type { StateModel } from '../parser/index.ts';
import type { StateSimpleStmt } from '../parser/ast.ts';

const newDropped = () =>
  droppedFeatures(
    {
      style: 'state styles',
      emphasis: 'label formatting',
      link: 'click actions and tooltips',
      accessibility: 'accTitle and accDescr',
    },
    { accessibility: ['AccTitle', 'AccDescr'] }
  );
type Dropped = ReturnType<typeof newDropped>;

type View = StatePrepared['groups'][number] | StatePrepared['nodes'][number];

function losesLabel(view: View, styledRows: boolean) {
  return (
    losesEmphasis(view.label, styledRows) ||
    ('rows' in view && losesEmphasis(view.rows, styledRows))
  );
}

function recordViews(state: StatePrepared, styledRows: boolean, dropped: Dropped) {
  const names = new Set<string>();
  const classes = new Set<string>();
  for (const view of [...state.groups, ...state.nodes]) {
    if ('region' in view && view.region) continue;
    if (styledRows ? partiallyStyled(view.style, false) : styled(view.style)) {
      dropped.add('style', view.ast);
      names.add(view.id);
      for (const cls of view.state?.classes ?? []) classes.add(cls);
    }
    if (losesLabel(view, styledRows)) dropped.add('emphasis', view.ast);
  }
  return { classes, names };
}
function declarations(
  root: AstNode,
  { classes, names }: ReturnType<typeof recordViews>,
  dropped: Dropped
) {
  function visit(ast: AstNode): void {
    const refs = (ast as Partial<StateSimpleStmt>).refs ?? [];
    const ids = ast.type === 'ClassDef' ? classes : names;
    if (['ClassDef', 'Class', 'Style'].includes(ast.type) && refs.some((id) => ids.has(id)))
      dropped.add('style', ast.id);
    ast.children?.forEach(visit);
  }
  visit(root);
}
export function warningsOf(model: StateModel, state: StatePrepared, ctx: TextRenderContext): void {
  const dropped = newDropped();
  const styledRows = Boolean(ctx.styleCells);
  const ids = recordViews(state, styledRows, dropped);
  for (const edge of state.edges)
    if (losesEmphasis(edge.label, styledRows)) dropped.add('emphasis', edge.ast);
  for (const link of model.links) dropped.add('link', link.ast);
  if (ctx.ast) declarations(ctx.ast, ids, dropped);
  for (const warning of dropped.warnings(ctx.ast)) ctx.warn(warning);
}
