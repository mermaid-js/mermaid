import { describe, it } from 'vitest';
import { grammarV12 } from '../../grammar-capture.ts';
import { checkSentences, v12Differs } from '../../grammar-sentences.ts';
import { grammarCapture } from './capture.ts';

/**
 * Grammar differential over generated sentences (R-PARSE-9): random derivations of
 * `grammar/ishikawa.ebnf`, weighted by how often the corpus uses each rule, with token texts
 * drawn from the corpus. The hand-written parser must agree with the reference parser on
 * accept/reject and AST shape, and mermaid\@12 on accept/reject.
 */
describe('ishikawa grammar differential (generated sentences)', () => {
  it('agrees on generated sentences', async () => {
    const v12 = grammarV12('ishikawa');
    for (const run of await grammarCapture.sentences())
      await checkSentences({ ...run, v12: v12Differs(v12.sentence, (result) => result.accepted) });
  }, 600_000);
});
