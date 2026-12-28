import type { LanguageFacet } from '@mermaid-js/core/parser-kit';
import { bowtieCompletions } from './facet/completions.ts';
import { bowtieHover } from './facet/hover.ts';
import { bowtieCategories } from './generated/categories.ts';
import { parseBowtie } from './parser/index.ts';
import type { BowtieDocument } from './parser/index.ts';
import { KEYWORDS } from './parser/tokens.ts';

export { bowtieCategories } from './generated/categories.ts';
export { bowtieDocs } from './generated/docs.ts';
export { detectBowtie, parseBowtie } from './parser/index.ts';
export type * from './parser/index.ts';

export const bowtieLanguage: LanguageFacet<BowtieDocument> = {
  id: 'bowtie',
  parse: (text, options) => parseBowtie(text, options),
  categories: bowtieCategories,
  namespaces: [['node']],
  declaredOnly: true,
  isValidId: (name) =>
    /^[A-Za-z][A-Za-z0-9_-]{0,63}$/.test(name) &&
    !Object.hasOwn(KEYWORDS, name) &&
    !['title', 'accTitle', 'accDescr'].includes(name)
      ? undefined
      : 'Use a non-keyword identifier of at most 64 letters, digits, underscores or hyphens, starting with a letter.',
  completions: bowtieCompletions,
  hover: bowtieHover,
};

export { bowtieLanguage as language };
