import { describe, it } from 'vitest';
import { grammarV12 } from '../../grammar-capture.ts';
import { checkSentences, v12Differs } from '../../grammar-sentences.ts';
import { grammarCapture } from './capture.ts';
import { v12Syntax } from './reference.ts';

/**
 * Grammar differential over generated sentences (R-PARSE-9): random derivations of
 * `grammar/xychart.ebnf`, weighted by how often the corpus uses each rule, with token texts
 * drawn from the corpus. The hand-written parser must agree with the reference parser on
 * accept/reject and AST shape, and mermaid\@12 on accept/reject, but for sentences with an
 * `errorbar:`, which v12 has no rule for.
 */
describe('xychart grammar differential (generated sentences)', () => {
  it('agrees on generated sentences', async () => {
    const v12 = grammarV12('xychart');
    const differs = v12Differs(v12.sentence, v12Syntax);
    for (const run of await grammarCapture.sentences())
      await checkSentences({
        ...run,
        v12: (text, accepted) =>
          /errorbar\s*:(?!%%)/i.test(text) ? Promise.resolve(undefined) : differs(text, accepted),
      });
  }, 600_000);
});
