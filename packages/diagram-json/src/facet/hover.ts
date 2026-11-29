/**
 * JSON diagram hover (DESIGN §4.5, D93): the header and the names `true`, `false` and `null`
 * show the one-line doc of the grammar file (`generated/docs.ts`). Never a preview.
 */
import type { DocumentView, Hover, HoverTarget } from '@mermaid-js/core/parser-kit';
import { keywordHover } from '@mermaid-js/shared/parser/facet';
import { jsonDocs } from '../generated/docs.ts';
import type { JsonDocument } from '../parser/ast.ts';

export function jsonHover(at: HoverTarget, doc: DocumentView<JsonDocument>): Hover | undefined {
  const t = at.token;
  return t ? keywordHover(doc.text, at.offset, t.range, undefined, jsonDocs[t.kind]) : undefined;
}
