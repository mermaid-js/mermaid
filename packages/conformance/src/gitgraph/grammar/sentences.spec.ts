import { describe, it } from 'vitest';
import { grammarV12 } from '../../grammar-capture.ts';
import { checkSentences, v12Differs } from '../../grammar-sentences.ts';
import { grammarCapture } from './capture.ts';
import { referenceVerdict, v12Syntax } from './reference.ts';

/**
 * Grammar differential over generated sentences (R-PARSE-9): random derivations of
 * `grammar/gitgraph.ebnf`, weighted by how often the corpus uses each rule, with token texts drawn
 * from the corpus (unclosed directives left out: v12 cut the text after them, so it is not
 * gitGraph token text). The hand-written parser must agree with the reference parser on
 * accept/reject and AST shape, and mermaid\@12 on accept/reject, but that v12 must reject every
 * sentence with a `click`, a statement of v13's own (mermaid-js/mermaid#5599).
 */
describe('gitGraph grammar differential (generated sentences)', () => {
  it('agrees on generated sentences', async () => {
    const v12 = grammarV12('gitgraph');
    const differs = v12Differs(v12.sentence, v12Syntax);
    const clicks = (text: string) => referenceVerdict(text).ast?.some((n) => n.type === 'Click');
    for (const run of await grammarCapture.sentences())
      await checkSentences({
        ...run,
        v12: (text, accepted) => differs(text, accepted && !clicks(text)),
      });
  }, 600_000);
});
