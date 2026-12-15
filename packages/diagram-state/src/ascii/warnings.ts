import type { TextRenderContext } from '@mermaid-js/core';
import type { AstNode } from '@mermaid-js/core/parser-kit';
import { droppedFeatures, styled } from '@mermaid-js/shared/ascii';
import { losesEmphasis, partiallyStyled } from '@mermaid-js/shared/ascii/styles';
import type { StatePrepared } from '../layout/index.ts';
import type { StateModel } from '../parser/index.ts';
import type { StateSimpleStmt } from '../parser/ast.ts';

const newDropped = (styledRows: boolean) =>
  droppedFeatures(
    {
      style: 'state styles',
      emphasis: 'label formatting',
      link: 'click actions and tooltips',
      accessibility: 'accTitle and accDescr',
    },
    {
      accessibility: ['AccTitle', 'AccDescr'],
      style: styledRows ? [] : ['ClassDef', 'Style', 'Class'],
    }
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
  const views = [...state.groups, ...state.nodes].filter((v) => !('region' in v && v.region));
  const applied = new Set(views.flatMap((v) => v.state?.classes ?? []));
  for (const view of views) {
    if (styledRows ? partiallyStyled(view.style, false) : styled(view.style)) {
      dropped.add('style', view.ast);
      names.add(view.id);
      for (const cls of view.state?.classes ?? []) classes.add(cls);
    }
    if (losesLabel(view, styledRows)) dropped.add('emphasis', view.ast);
  }
  return { classes, names, applied };
}
function declarations(
  root: AstNode,
  { classes, names, applied }: ReturnType<typeof recordViews>,
  dropped: Dropped
) {
  function visit(ast: AstNode): void {
    const refs = (ast as Partial<StateSimpleStmt>).refs ?? [];
    if (ast.type === 'ClassDef' && refs.some((name) => !applied.has(name)))
      dropped.add('style', ast.id);
    const ids = ast.type === 'ClassDef' ? classes : names;
    if (['ClassDef', 'Class', 'Style'].includes(ast.type) && refs.some((id) => ids.has(id)))
      dropped.add('style', ast.id);
    ast.children?.forEach(visit);
  }
  visit(root);
}
export function warningsOf(model: StateModel, state: StatePrepared, ctx: TextRenderContext): void {
  const styledRows = Boolean(ctx.styleCells);
  const dropped = newDropped(styledRows);
  const ids = recordViews(state, styledRows, dropped);
  for (const edge of state.edges)
    if (losesEmphasis(edge.label, styledRows)) dropped.add('emphasis', edge.ast);
  for (const link of model.links) dropped.add('link', link.ast);
  if (ctx.ast && styledRows) declarations(ctx.ast, ids, dropped);
  for (const warning of dropped.warnings(ctx.ast)) ctx.warn(warning);
}
