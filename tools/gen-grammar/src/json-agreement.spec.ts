/**
 * JSON diagram highlighting (#1521, language.md step 3): the four-way agreement of the
 * kind → category table with the generated TextMate, Monarch and Lezer grammars over the JSON
 * corpus, as `pie-agreement.spec.ts` checks pie.
 */
import { describe, expect, it } from 'vitest';
import {
  detectJson,
  jsonCategories,
  JsonTokenKind as T,
  jsonTokens,
} from '@mermaid-js/diagram-json/language';
import { agreement, corpus, highlighters } from './agreement-testing.ts';

/** Sources for the kinds the corpus lacks. */
const FIXTURES: [string, string][] = [
  ['beta header', 'json-beta\n{}\n'],
  ['array', 'json\n[1, -2.5e3, "a", true, false, null, [], {}]\n'],
  ['nested', 'json\n{ "a": { "b": [ { "c": null } ] },\n  "d": "x" }\n'],
  ['escapes', String.raw`json` + '\n' + String.raw`{ "a\"b": "c\\d é \/" }` + '\n'],
  ['comments', '%% before\njson %% after the header\n{ "a": 1 }\n%% below\n'],
  ['directive', 'json\n%%{init: {}}%%\n{ "a": 1 }\n'],
  ['percent in a string', 'json\n{ "a": "100%% sure" }\n'],
  ['scalar', 'json\n"alone"\n'],
  [
    'classes and styles',
    'json\nclassDef hot,cold fill:#f96, stroke:#333\nclass ["first name"],a[0] hot\n{}\nstyle $ stroke-width:2px\n',
  ],
];

describe('four-way highlighting agreement (json)', () => {
  it('table, TextMate, Monarch and Lezer give every token the same category', async () => {
    const sources = corpus(detectJson);
    expect(sources.length).toBeGreaterThan(0);
    const result = agreement(
      // The lexer removes nothing before it lexes: comments and directives are its own tokens.
      { kinds: T, categories: jsonCategories, tokens: jsonTokens, holes: () => [] },
      await highlighters('json'),
      [...FIXTURES, ...sources]
    );
    expect(result.disagreements).toEqual({});
    expect(result.missing, 'kinds with no sample').toEqual([]);
  }, 120_000);
});
