import type { LanguageFacet } from '@mermaid-js/core/parser-kit';
import { completionPlace, keywordCompletions, keywordHover } from '@mermaid-js/shared/parser/facet';
import type { TypedKeywordItem } from '@mermaid-js/shared/parser/facet';
import { orgchartCategories } from './generated/categories.ts';
import { orgchartDocs } from './generated/docs.ts';
import type { OrgChartDocument } from './parser/ast.ts';
import { parseOrgChart } from './parser/parser.ts';
import { T } from './parser/tokens.ts';

const items: readonly TypedKeywordItem[] = [
  { kind: T.Header, label: 'orgchart', item: 'keyword' },
  { kind: T.Header, label: 'orgchart-beta', item: 'keyword' },
  { kind: T.Staff, label: 'staff', item: 'keyword', insert: 'staff ' },
  { kind: T.Title, label: 'title', item: 'keyword', insert: 'title ' },
  { kind: T.AccTitle, label: 'accTitle', item: 'keyword', insert: 'accTitle: ' },
  { kind: T.AccDescr, label: 'accDescr', item: 'keyword', insert: 'accDescr: ' },
];

export const language: LanguageFacet<OrgChartDocument> = {
  id: 'orgchart',
  parse: (text, options) => parseOrgChart(text, options),
  categories: orgchartCategories,
  namespaces: [['node']],
  isValidId: (name) =>
    /^[^\s"[\]]+$/.test(name) ? undefined : 'An id cannot contain whitespace, quotes or brackets.',
  completions: (probe, doc) => {
    const at = completionPlace(probe, doc, /[\s:]/);
    return at ? keywordCompletions(items, at.expected, at.prefix, at.range, orgchartDocs) : [];
  },
  hover: (at, doc) => {
    const token = at.token;
    if (!token) return undefined;
    let word: string | undefined;
    let kind = token.kind;
    if (kind === T.Title) word = 'title';
    else if (kind === T.AccTitle) word = 'accTitle';
    else if (kind === T.AccDescr) word = 'accDescr';
    else if (kind === T.Staff) {
      word = 'staff';
      kind = T.Staff;
    }
    return keywordHover(doc.text, at.offset, token.range, word, orgchartDocs[kind]);
  },
};

export { orgchartCategories } from './generated/categories.ts';
export { orgchartDocs } from './generated/docs.ts';
