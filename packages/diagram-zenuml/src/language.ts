/**
 * ZenUML language facet (`@mermaid-js/diagram-zenuml/language`, DESIGN §4.5, R-LANG-8, D89):
 * the parser entry and the tables the language service needs. Nothing reachable from here
 * imports the layout, theme or a renderer; the import-boundary lint and the bench's language
 * bundle spec hold that in place.
 */
import type { LanguageFacet } from '@mermaid-js/core/parser-kit';
import { zenumlCompletions } from './facet/completions.ts';
import { zenumlHover } from './facet/hover.ts';
import { participantReason, quoteParticipant } from './facet/names.ts';
import { zenumlCategories } from './generated/categories.ts';
import { parseZenuml } from './parser/index.ts';
import type { ZenumlDocument } from './parser/index.ts';

export { zenumlCategories } from './generated/categories.ts';
export { zenumlDocs } from './generated/docs.ts';
export { detectZenuml, parseZenuml, T, ZenumlTokenKind, zenumlTokens } from './parser/index.ts';
export type * from './parser/index.ts';

/** The ZenUML language facet. */
export const zenumlLanguage: LanguageFacet<ZenumlDocument> = {
  id: 'zenuml',
  parse: (text, options) => parseZenuml(text, options),
  categories: zenumlCategories,
  namespaces: [['participant']],
  isValidId: participantReason,
  quoteId: quoteParticipant,
  completions: zenumlCompletions,
  hover: zenumlHover,
};

/** The facet under the fixed name the language service imports (manifest `language`, D89). */
export { zenumlLanguage as language };
