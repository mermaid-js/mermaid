import type { DocumentView, Hover, HoverTarget } from '@mermaid-js/core/parser-kit';
import { keywordHover } from '@mermaid-js/shared/parser/facet';
import { bowtieDocs } from '../generated/docs.ts';
import type { BowtieDocument } from '../parser/ast.ts';
import { T } from '../parser/tokens.ts';

const TEXT_WORDS: Readonly<Partial<Record<number, string>>> = {
  [T.Title]: 'title',
  [T.AccTitle]: 'accTitle',
  [T.AccDescr]: 'accDescr',
};

export function bowtieHover(at: HoverTarget, doc: DocumentView<BowtieDocument>): Hover | undefined {
  if (at.symbol) {
    const symbol = at.symbol;
    const node = doc.result.ast.children.find(
      (child) => child.type === 'Node' && child.name === symbol.name
    );
    if (node?.type === 'Node')
      return {
        range: symbol.range,
        contents: `\`${symbol.name}\`: ${node.kind}. A supplied declaration; effectiveness is not inferred.`,
      };
  }
  const token = at.token;
  return token
    ? keywordHover(doc.text, at.offset, token.range, TEXT_WORDS[token.kind], bowtieDocs[token.kind])
    : undefined;
}
