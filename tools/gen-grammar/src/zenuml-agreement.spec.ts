/**
 * ZenUML diagram highlighting (D94): the four-way agreement of the kind → category table with
 * the generated TextMate, Monarch and Lezer grammars over the ZenUML corpus and fixtures
 * exercising every token kind in `T`.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  detectZenuml,
  parseZenuml,
  T,
  zenumlCategories,
  zenumlTokens,
} from '@mermaid-js/diagram-zenuml/language';
import { agreement, corpus, highlighters, ROOT } from './agreement-testing.ts';

const AGREE_MMD = readFileSync(
  join(ROOT, 'packages/diagram-zenuml/grammar/zenuml.agree.mmd'),
  'utf8'
);

/** Sources covering every ZenUML token kind (including comments and directives). */
const FIXTURES: [string, string][] = [
  ['grammar/zenuml.agree.mmd', AGREE_MMD],
  [
    'accessibility and comments',
    [
      '%% leading comment',
      'zenuml',
      '%%{init: {}}%%',
      '/* block comment */',
      '  accTitle: Order Flow',
      '  accDescr: Single line description',
      '  accDescr {',
      '    Multi line description',
      '  }',
      '  // ZenUML note comment',
      '  Alice->Bob: Hello world',
    ].join('\n'),
  ],
  [
    'participants, wrappers, stereotypes, colors and aliases',
    [
      'zenuml',
      '  @startuml',
      '  @Starter(Client)',
      '  @Actor <<human>> User as "End User" #E0F7FA 120',
      '  @Database Repo as OrderRepo #lightblue',
      '  @EC2 "Service A"',
      '  group Backend #FAFAFA {',
      '    2ndSvc',
      '    my-service',
      '  }',
      '  @enduml',
    ].join('\n'),
  ],
  [
    'fragments, modifiers, literals, operators and ref',
    [
      'zenuml',
      '  title Complete Syntax',
      '  const x = A.run(1, 3.14, true, false, null, nil);',
      '  readonly y = await B.check(a == b && c != d || e <= f && g >= h);',
      '  static z = C.calc(a + b - c * d / e % f, !g, a < b, a > b);',
      '  if (x == 1) {',
      '    while (x > 0) {',
      '      for (i = 0) {',
      '        forEach (item) {',
      '          loop (retry) {',
      '            opt (cached) {',
      '              par {',
      '                critical (lock) {',
      '                  section (prep) {',
      '                    frame (sub) {',
      '                      A->B: work',
      '                    }',
      '                  }',
      '                }',
      '              }',
      '            }',
      '          }',
      '        }',
      '      }',
      '    }',
      '  } else if (x == 2) {',
      '    try {',
      '      r = new Receipt("ok")',
      '    } catch (err) {',
      '      @return B-->A: error',
      '    } finally {',
      '      A.close()',
      '    }',
      '  } else {',
      '    return x',
      '  }',
      '  ref (A, B) "Shared Auth"',
      '  == End ==',
    ].join('\n'),
  ],
];

describe('four-way highlighting agreement (zenuml)', () => {
  it('table, TextMate, Monarch and Lezer give every token the same category', async () => {
    const sources = corpus(detectZenuml);
    expect(sources.length).toBeGreaterThan(0);
    const result = agreement(
      // The lexer emits comments and directives as tokens rather than stripping them.
      { kinds: T, categories: zenumlCategories, tokens: zenumlTokens, holes: () => [] },
      await highlighters('zenuml'),
      [...FIXTURES, ...sources]
    );
    expect(result.disagreements).toEqual({});
    expect(result.missing, 'kinds with no sample').toEqual([]);
  }, 120_000);

  it('grammar/zenuml.agree.mmd has multi-line folding spans and >5 semantic tokens', () => {
    const parsed = parseZenuml(AGREE_MMD, { keepTokens: true });
    expect(parsed.diagnostics).toEqual([]);
    expect(parsed.tokens!.length).toBeGreaterThan(5);
    const folds = parsed.statements.filter((s) =>
      AGREE_MMD.slice(s.range.start, s.range.end).includes('\n')
    );
    expect(folds.length).toBeGreaterThan(0);
  });
});
