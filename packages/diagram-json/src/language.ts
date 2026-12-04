/**
 * JSON diagram language facet (`@mermaid-js/diagram-json/language`, DESIGN §4.5, R-LANG-8, D89):
 * the parser entry and the tables the language service needs. Nothing reachable from here
 * imports the layout or the renderer; the import-boundary lint and the bench's language bundle
 * spec hold that in place.
 *
 * Completion offers the header, `true`, `false` and `null`, the statements and `direction`'s
 * values, the paths of the document after `class` and `style`, and the `classDef` names after a
 * `class` path (#1530). Hover shows each keyword's doc from the grammar file, a class's
 * `classDef` and the value a path names. No symbols: nothing in the document is a name that can
 * be renamed, so definition and references are empty and rename is refused.
 */
import type { LanguageFacet } from '@mermaid-js/core/parser-kit';
import { preprocess } from '@mermaid-js/core/preprocess';
import { jsonCompletions } from './facet/completions.ts';
import { jsonHover } from './facet/hover.ts';
import { jsonCategories } from './generated/categories.ts';
import { yamlCategories } from './generated/yaml.categories.ts';
import { detectYaml, parseJson, parseYamlDiagram } from './parser/index.ts';
import type { JsonDocument } from './parser/index.ts';

export { jsonCategories } from './generated/categories.ts';
export { jsonDocs } from './generated/docs.ts';
export { yamlCategories } from './generated/yaml.categories.ts';
export { yamlDocs } from './generated/yaml.docs.ts';
export {
  detectJson,
  detectYaml,
  JsonTokenKind,
  jsonTokens,
  parseJson,
  parseYamlDiagram,
  YamlKind,
  yamlTokens,
} from './parser/index.ts';
export type * from './parser/index.ts';

const NO_IDS = 'A JSON diagram has nothing to rename: it has no ids.';
const CATEGORIES = Object.freeze({ ...jsonCategories, ...yamlCategories });

/** The JSON diagram facet. */
export const jsonLanguage: LanguageFacet<JsonDocument> = {
  id: 'json',
  parse: (text, options) => {
    const preprocessed = preprocess(text);
    const parseOptions = { ...options, preprocessed };
    return detectYaml(text, preprocessed)
      ? parseYamlDiagram(text, parseOptions)
      : parseJson(text, parseOptions);
  },
  categories: CATEGORIES,
  namespaces: [],
  isValidId: () => NO_IDS,
  completions: jsonCompletions,
  hover: jsonHover,
};

/** The facet under the fixed name the language service imports (manifest `language`, D89). */
export { jsonLanguage as language };
