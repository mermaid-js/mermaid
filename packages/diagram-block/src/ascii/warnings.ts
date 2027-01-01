// What block text output cannot show (D82, R-ASCII-5, pitfall 22): one `ASCII_DROPPED` warning
// per feature kind, one `ASCII_SHAPE` for the shapes drawn as plain boxes and one `ASCII_ROUTE`
// for the edges no free route was found for, each naming AST ids. The composites' palette and
// every other theme colour are dropped silently (text has no colour, as kanban's columns);
// `block.padding` is px geometry, ignored with no warning (D449).
import { partiallyStyled } from '@mermaid-js/shared/ascii/styles';
import { styleStatementIds } from '@mermaid-js/shared/ascii/styled-graph';
import type { Warning } from '@mermaid-js/core';
import type { AstId, AstNode } from '@mermaid-js/core/parser-kit';
import type { BlockClassDefNode } from '../parser/ast.ts';
import type { Block, BlockModel } from '../model.ts';
import { hasTextForm } from './draw.ts';
import { textLabel, type BlockText, type TextLabelOptions } from './grid.ts';
import { asciiDropped } from '@mermaid-js/shared/ascii';
import type {
  AsciiDroppedWarning as SharedAsciiDroppedWarning,
  AsciiRouteWarning,
} from '@mermaid-js/shared/ascii';

/** The feature kinds an `ASCII_DROPPED` warning names, in the order they are reported. */
export type AsciiDroppedFeature = 'style' | 'emphasis' | 'accessibility';

/** One feature kind text output dropped (D82). */
export type AsciiDroppedWarning = SharedAsciiDroppedWarning<AsciiDroppedFeature>;

/** The blocks drawn as plain boxes because their shape has no text form (D82). */
export interface AsciiShapeWarning extends Warning {
  readonly code: 'ASCII_SHAPE';
  readonly shapes: readonly string[];
  readonly astIds: readonly string[];
}

export type { AsciiRouteWarning };

export type AsciiWarning = AsciiDroppedWarning | AsciiShapeWarning | AsciiRouteWarning;

const WHAT: Record<AsciiDroppedFeature, string> = {
  style: 'colours and styles (style, classDef, class)',
  emphasis: 'bold and italic text',
  accessibility: 'accTitle and accDescr',
};

function statementIds(
  ast: AstNode | undefined,
  matches: (node: AstNode) => boolean,
  out: string[]
): void {
  if (!ast) return;
  const stack = [ast];
  while (stack.length > 0) {
    const n = stack.pop()!;
    if (matches(n)) out.push(n.id);
    const kids = n.children ?? [];
    for (let i = kids.length - 1; i >= 0; i--) stack.push(kids[i]!);
  }
}

function blocks(model: BlockModel): Block[] {
  const out: Block[] = [];
  const stack = [...model.blocks].reverse();
  while (stack.length > 0) {
    const b = stack.pop()!;
    out.push(b);
    for (let i = b.children.length - 1; i >= 0; i--) stack.push(b.children[i]!);
  }
  return out;
}

function reportStyles(
  model: BlockModel,
  grid: BlockText,
  ast: AstNode | undefined,
  labels: TextLabelOptions,
  dropped: (feature: AsciiDroppedFeature, astIds: string[]) => void
): void {
  const all = blocks(model);
  const ids: string[] = [];
  if (labels.styleOf) {
    const affected = new Set(
      grid.boxes
        .filter((box) => box.style && partiallyStyled(box.style, false))
        .map((box) => box.ast)
    );
    ids.push(...affected);
    if (affected.size) {
      ids.push(
        ...styleStatementIds(
          all.filter((b) => affected.has(b.ast)),
          false,
          ast
        )
      );
    }
    const applied = new Set(all.flatMap((b) => b.classes));
    statementIds(
      ast,
      (n) => n.type === 'ClassDef' && !applied.has((n as BlockClassDefNode).name),
      ids
    );
  } else {
    for (const b of all) if (b.classes.length || b.styles.length) ids.push(b.ast);
    statementIds(ast, (n) => ['ClassDef', 'Class', 'Style'].includes(n.type), ids);
  }
  if (ids.length) dropped('style', ids);
}

function reportAccessibility(
  model: BlockModel,
  ast: AstNode | undefined,
  dropped: (feature: AsciiDroppedFeature, astIds: string[]) => void
): void {
  if (model.accTitle === '' && model.accDescr === '') return;
  const ids: string[] = [];
  statementIds(ast, (n) => n.type === 'AccTitle' || n.type === 'AccDescr', ids);
  dropped('accessibility', ids);
}

/** The warnings for one drawing. */
export function asciiWarnings(
  model: BlockModel,
  grid: BlockText,
  forced: readonly AstId[],
  ast: AstNode | undefined,
  labels: TextLabelOptions
): AsciiWarning[] {
  const out: AsciiWarning[] = [];
  const dropped = (feature: AsciiDroppedFeature, astIds: string[]): void =>
    void out.push(asciiDropped(feature, astIds, WHAT[feature]));
  reportStyles(model, grid, ast, labels, dropped);
  const emphasis = grid.boxes.filter((b) => b.emphasis).map((b) => b.ast);
  for (const e of model.edges)
    if (e.label !== '' && textLabel(e, labels).emphasis) emphasis.push(e.ast);
  if (emphasis.length > 0)
    out.push(
      asciiDropped('emphasis', emphasis, labels.styleOf ? 'label formatting' : WHAT.emphasis)
    );
  reportAccessibility(model, ast, dropped);
  const shapes: string[] = [];
  const shaped: string[] = [];
  for (const b of grid.boxes) {
    if (b.frame || hasTextForm(b.type)) continue;
    if (!shapes.includes(b.type)) shapes.push(b.type);
    shaped.push(b.ast);
  }
  if (shapes.length > 0)
    out.push({
      code: 'ASCII_SHAPE',
      shapes,
      astIds: shaped,
      message: `Text output draws these shapes as plain boxes: ${shapes.join(', ')}.`,
    });
  if (forced.length > 0)
    out.push({
      code: 'ASCII_ROUTE',
      astIds: forced,
      message: `No free route for edges ${forced.join(', ')}; their lines cross other lines or boxes.`,
    });
  return out;
}
