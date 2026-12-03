import { describe, expect, it } from 'vitest';
import { gateLexer } from './lexer-gate.ts';

/**
 * PEG lexer-parity gate (parser-method §1, D213, D220, spec #526 T1): the v13 PEG lexer emits the
 * same tokens and hidden tokens, by Chevrotain token type name and image, as the
 * `railroadPeg` lexer of `@mermaid-js/parser@2.0.1`, on the text v12 lexed. Normalisation and
 * routing: `lexer-gate.ts` and `corpus.ts`. The corpus is the e2e fixtures, the harvested v12
 * spec strings and `corpus/railroad-cases.json` (the spec's quirks and rejected inputs, line
 * separators), each also with CRLF line breaks and with comment lines added (`commented()`).
 *
 * Excluded ({@link EXCLUDED}): nothing. `railroad-cases/directive-in-line-unclosed`, a `%%{`
 * after a rule that is never closed, is compared in every variant: core's preprocess gives it
 * the span v12's directive regex removed (D868).
 *
 * Routed by core's preprocess but never lexed by v12 ({@link NOT_REACHED}):
 * `railroad-cases/header-empty-front-matter` as written and as CRLF, an empty `---\n---` front
 * matter block. Core reads it as front matter; v12's front-matter regex needs a line between the
 * fences, so v12 rejects the source ("Diagrams beginning with --- are not valid") before any
 * railroad parser. An accept-only difference in core's preprocess, shared by every type, not
 * in a PEG lexer rule; its `commented()` copy (a comment line between the fences) is gated.
 *
 * Every other source routed to PEG reaches v12's PEG lexer, and no unrouted source (a
 * `commented()` copy whose cut falls inside the header) does.
 */
const NOT_REACHED: readonly string[] = [
  'railroad-cases/header-empty-front-matter',
  'railroad-cases/header-empty-front-matter (CRLF)',
];
const EXCLUDED: ReadonlySet<string> = new Set();

describe('railroad PEG lexer parity with @mermaid-js/parser@2.0.1 (Chevrotain)', () => {
  it('emits the same tokens over the e2e fixtures, the v12 spec strings and the cases', async () => {
    const r = await gateLexer('railroadPeg', EXCLUDED);
    process.stdout.write(
      `railroad PEG lexer parity: ${r.compared} of ${r.routed} sources lexed by v12, ${r.errors} with a lexer error\n`
    );
    expect(r.diffs).toEqual([]);
    expect(r.excluded).toEqual([...EXCLUDED].sort());
    expect(r.accepted).toEqual([]);
    expect(r.unreached).toEqual([...NOT_REACHED].sort());
    expect(r.strays).toEqual([]);
    // Every e2e fixture of the notation reaches its lexer (`pr-check/` and `nightly-check/`).
    expect(r.e2e).toBe(10);
    expect(r.errors).toBeGreaterThan(0);
  }, 300_000);
});
