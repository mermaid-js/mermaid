import { describe, expect, it } from 'vitest';
import { grammarV12 } from '../../grammar-capture.ts';
import { checkSentences, v12Differs } from '../../grammar-sentences.ts';
import { grammarCapture } from './capture.ts';
import { NOTATIONS } from './railroad-grammar.ts';
import { v12Syntax } from './reference.ts';

/** The runs, one per notation, learnt once for the four. */
const runs = grammarCapture.sentences();

/**
 * Grammar differential over generated sentences (R-PARSE-9), per notation: random derivations
 * of the notation's grammar file, weighted by how often the corpus uses each rule, with token
 * texts drawn from the corpus (unclosed directives left out; `capture.ts`). The hand-written
 * parser must agree with the reference parser on accept/reject and AST shape, and mermaid\@12, as
 * captured, on accept/reject.
 */
describe.each(NOTATIONS)('railroad grammar differential, generated sentences (%s)', (notation) => {
  it('agrees on generated sentences', async () => {
    const run = (await runs).find((r) => r.name === `railroad ${notation}`);
    expect(run).toBeDefined();
    const differs = v12Differs(grammarV12('railroad').sentence, v12Syntax);
    await checkSentences({
      ...run!,
      // #9324: a generated EBNF sentence with a `title`-prefixed name (or a rule named `title`)
      // is read as names now, where v12 split them; v12 is not compared on those.
      v12: (text, accepted) =>
        notation === 'railroadEbnf' && /\btitle[\w-]|\btitle\s*(?:::=|=)/.test(text)
          ? Promise.resolve(undefined)
          : differs(text, accepted),
    });
  }, 600_000);
});
