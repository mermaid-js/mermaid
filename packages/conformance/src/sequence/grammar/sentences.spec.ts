import { describe, it } from 'vitest';
import { grammarV12 } from '../../grammar-capture.ts';
import { checkSentences, v12Differs } from '../../grammar-sentences.ts';
import { d875Sentence } from '../d875.ts';
import { grammarCapture } from './capture.ts';
import { v12Syntax } from './reference.ts';

/**
 * Grammar differential over generated sentences (R-PARSE-9): random derivations of
 * `grammar/sequence.ebnf`, weighted by how often the corpus uses each rule, with token texts
 * drawn from the corpus. The hand-written parser must agree with the reference parser on
 * accept/reject and AST shape, and mermaid\@12 on accept/reject, but where D875 explains why
 * mermaid\@12 (12.4.0) rejects a sentence the grammar accepts (`d875Sentence`).
 */
describe('sequence grammar differential (generated sentences)', () => {
  it('agrees on generated sentences', async () => {
    const v12 = grammarV12('sequence');
    const differs = v12Differs(v12.sentence, v12Syntax);
    const v12Side = async (text: string, accepted: boolean) => {
      const diff = await differs(text, accepted);
      return diff !== undefined && accepted && d875Sentence(text) ? undefined : diff;
    };
    for (const run of await grammarCapture.sentences())
      await checkSentences({ ...run, v12: v12Side });
  }, 600_000);
});
