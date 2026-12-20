import { describe, it } from 'vitest';
import { grammarV12 } from '../../grammar-capture.ts';
import { checkSentences, v12Differs } from '../../grammar-sentences.ts';
import { pr8653Sentence } from '../pr8653.ts';
import { grammarCapture } from './capture.ts';
import { v12Syntax } from './reference.ts';

/**
 * Grammar differential over generated sentences (R-PARSE-9): random derivations of
 * `grammar/eventmodeling.ebnf`, weighted by how often the corpus uses each rule, with token texts drawn
 * from the corpus (without `NOT_LEARNT` of `reference.ts`). The hand-written parser must agree with the reference parser on
 * accept/reject and AST shape, and mermaid\@12 on accept/reject, except where the data and
 * `gwt` forms #8653 added explain the difference (`pr8653Sentence`, ahead of the oracle bump).
 */
describe('eventmodeling grammar differential (generated sentences)', () => {
  it('agrees on generated sentences', async () => {
    const v12 = grammarV12('eventmodeling');
    const differs = v12Differs(v12.sentence, v12Syntax);
    const v12Side = async (text: string, accepted: boolean) => {
      const diff = await differs(text, accepted);
      return diff !== undefined && pr8653Sentence(text) ? undefined : diff;
    };
    for (const run of await grammarCapture.sentences())
      await checkSentences({ ...run, v12: v12Side });
  }, 600_000);
});
