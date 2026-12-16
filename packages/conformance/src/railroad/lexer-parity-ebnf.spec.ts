import { describe, expect, it } from 'vitest';
import { gateLexer } from './lexer-gate.ts';

/**
 * EBNF lexer-parity gate (parser-method §1, D213, D220, spec #526 T1): the v13 EBNF lexer emits the
 * same tokens and hidden tokens, by Chevrotain token type name and image, as the
 * `railroadEbnf` lexer of `@mermaid-js/parser@2.0.1`, on the text v12 lexed. Normalisation and
 * routing: `lexer-gate.ts` and `corpus.ts`. The corpus is the e2e fixtures, the harvested v12
 * spec strings and `corpus/railroad-cases.json` (the spec's quirks and rejected inputs, line
 * separators), each also with CRLF line breaks and with comment lines added (`commented()`).
 *
 * Nothing is excluded: every source routed to EBNF is compared. The one intentional difference
 * from v12's tokens (#9324, listed in {@link DIVERGENT}) is a name that starts with `title`
 * inside a rule or before `=`/`::=`, which v12 split into TITLE and the rest.
 *
 * Every source routed to EBNF reaches v12's EBNF lexer, and no unrouted source (a `commented()`
 * copy whose cut falls inside the header) does.
 */
const EXCLUDED: ReadonlySet<string> = new Set<string>();

/** Sources whose tokens differ from v12's on purpose (#9324), each with its variants. */
const DIVERGENT: readonly string[] = [
  'railroad-cases/title-as-name-ebnf',
  'railroad-cases/title-as-name-ebnf (CRLF)',
  'railroad-cases/title-dash-ebnf',
  'railroad-cases/title-dash-ebnf (CRLF)',
  'railroad-cases/title-prefix-ebnf',
  'railroad-cases/title-prefix-ebnf (CRLF)',
  'railroad-cases/title-prefix-ebnf (commented)',
  'railroad-cases/title-reference-ebnf',
  'railroad-cases/title-reference-ebnf (CRLF)',
  'railroad-cases/title-reference-ebnf (commented)',
];

describe('railroad EBNF lexer parity with @mermaid-js/parser@2.0.1 (Chevrotain)', () => {
  it('emits the same tokens over the e2e fixtures, the v12 spec strings and the cases', async () => {
    const r = await gateLexer('railroadEbnf', EXCLUDED);
    process.stdout.write(
      `railroad EBNF lexer parity: ${r.compared} of ${r.routed} sources lexed by v12, ${r.errors} with a lexer error\n`
    );
    expect(r.diffs.map((d) => d.split(' tokens ')[0]).sort()).toEqual([...DIVERGENT].sort());
    expect(r.excluded).toEqual([...EXCLUDED].sort());
    expect(r.accepted).toEqual([]);
    expect(r.unreached).toEqual([]);
    expect(r.strays).toEqual([]);
    // Every e2e fixture of the notation reaches its lexer (`pr-check/` and `nightly-check/`).
    expect(r.e2e).toBe(15);
    expect(r.errors).toBeGreaterThan(0);
  }, 300_000);
});
