/**
 * Pie hover (DESIGN §4.5, D93): a section's label or value shows its value and its share of
 * the chart, as the percentage drawn on its slice (`toFixed(0)` over the sum of every section,
 * as v12), and says when the section is a repeat, negative or too large; a keyword the
 * one-line doc of the grammar file (`generated/docs.ts`). Never a preview.
 */
import type { DocumentView, Hover, HoverTarget, Range } from '@mermaid-js/core/parser-kit';
import { pieDocs } from '../generated/docs.ts';
import type { PieModel } from '../model.ts';
import type { PieDocument, PieSliceNode } from '../parser/ast.ts';
import { pieSum } from '../shares.ts';
import { T } from '../parser/tokens.ts';
import { code } from './tables.ts';
import { inside, keywordHover } from '@mermaid-js/shared/parser/facet';

/** Statement tokens that hold their text too: only the keyword is hovered. */
const VALUE_WORDS: Readonly<Partial<Record<number, string>>> = {
  [T.Title]: 'title',
  [T.AccTitle]: 'accTitle',
  [T.AccDescr]: 'accDescr',
};

function sliceHover(node: PieSliceNode, model: PieModel): string {
  const head = `**slice** ${code(node.label)}`;
  if (node.value < 0) {
    return `${head}\n\nValue: ${node.value}. Negative values are not allowed in pie charts, so this section is left out.`;
  }
  if (!Number.isFinite(node.value)) {
    return `${head}\n\nThis value is too large to draw, so this section is left out.`;
  }
  const first = model.sections.find((s) => s.label === node.label);
  if (!first) return head;
  // Shares as the layout takes them (D226): the total is left out when it is past a double.
  const { unit, sum } = pieSum(model.sections.map((s) => s.value));
  const total = unit * sum;
  const of = Number.isFinite(total) ? ` of ${total}` : '';
  const share = sum > 0 ? ` · ${((first.value / unit / sum) * 100).toFixed(0)}%${of}` : '';
  const repeat =
    first.astId === node.id
      ? ''
      : `\n\nRepeated: this value, ${node.value}, is ignored and the first is kept.`;
  return `${head}\n\nValue: ${first.value}${share}${repeat}`;
}

export function pieHover(at: HoverTarget, doc: DocumentView<PieDocument>): Hover | undefined {
  const { text, result } = doc;
  const model = result.model as PieModel;
  const t = at.token;
  // A section: its label (quotes included) or its value.
  if (at.symbol?.kind === 'slice' || t?.kind === T.String || t?.kind === T.Number) {
    for (const node of result.ast.children) {
      if (node.type !== 'Slice') continue;
      let range: Range | undefined;
      if (inside(at.offset, node.stringRange)) range = at.symbol?.range ?? node.stringRange;
      else if (inside(at.offset, node.valueRange)) range = node.valueRange;
      if (range) return { range, contents: sliceHover(node, model) };
    }
  }
  if (!t) return undefined;
  const docText = t.kind === T.String || t.kind === T.Colon ? undefined : pieDocs[t.kind];
  return keywordHover(text, at.offset, t.range, VALUE_WORDS[t.kind], docText);
}
