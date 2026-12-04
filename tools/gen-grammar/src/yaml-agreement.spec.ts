/**
 * YAML diagram highlighting (#1633, language.md step 3): the four-way agreement of the
 * kind → category table with the generated TextMate, Monarch and Lezer grammars over the YAML
 * corpus and fixtures.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  detectYaml,
  yamlCategories,
  YamlKind as T,
  yamlTokens,
} from '@mermaid-js/diagram-json/language';
import { agreement, corpus, highlighters, ROOT } from './agreement-testing.ts';
import { GRAMMARS } from './generate.ts';

const grammarFile = (name: string) =>
  readFileSync(join(ROOT, 'packages/diagram-json/grammar', name), 'utf8');

/** Sources covering every kind and edge case in `yaml.ebnf`. */
const FIXTURES: [string, string][] = [
  ['sample', grammarFile('yaml.sample.mmd')],
  ['agree', grammarFile('yaml.agree.mmd')],
  ['beta header', 'yaml-beta\na: 1\n'],
  [
    'statements before body',
    'yaml\ndirection TD\nclassDef hot,cold fill:#f96\nclass a,b[0] hot\nstyle c stroke:#333\na.b@{ view: collapsed }\naccTitle: T %% note\naccDescr: D\n---\na:\n  b: [1, 2]\n',
  ],
  [
    'multiline accDescr and directives',
    '%% before\nyaml %% after header\n%%{init: {}}%%\naccDescr {\n  multi\n  line\n}\n# body\nx: true\n',
  ],
  [
    'flow and scalars',
    "yaml\n{ \"k\\\"1\": 'it''s ok', num: [0, -2.5e3, 0x1F, 0o755, 0b101, .inf, .nan], b: [true, false, null, ~], s: http://a#b }\n...\n",
  ],
  [
    'indented separator and comments',
    '  yaml\n  classDef c fill:#fff\n  ---\n  # indented comment\n  - item one # inline\n  - &anc\n    nested: *anc\n  block: |-\n    plain line\n',
  ],
  [
    'statement keywords as yaml keys',
    'yaml\ndirection: RL\nclass: foo\nstyle: bar\naccTitle: baz\nyaml: 1\n',
  ],
];

describe('four-way highlighting agreement (yaml)', () => {
  it('table, TextMate, Monarch and Lezer give every token the same category', async () => {
    const target = GRAMMARS.find((g) => g.type === 'yaml');
    if (!target) throw new Error('no GRAMMARS row for yaml');
    const sources = corpus(detectYaml);
    expect(sources.length).toBeGreaterThan(0);
    const result = agreement(
      // The lexer removes nothing before it lexes: comments and directives are its own tokens.
      { kinds: T, categories: yamlCategories, tokens: yamlTokens, holes: () => [] },
      await highlighters(target),
      [...FIXTURES, ...sources]
    );
    expect(result.disagreements).toEqual({});
    expect(result.missing, 'kinds with no sample').toEqual([]);
  }, 120_000);
});
