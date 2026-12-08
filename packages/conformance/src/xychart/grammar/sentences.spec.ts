import { describe, it } from 'vitest';
import { grammarV12 } from '../../grammar-capture.ts';
import { checkSentences, v12Differs } from '../../grammar-sentences.ts';
import { grammarCapture } from './capture.ts';
import { orientationAsText } from '../corpus.ts';
import { v12Syntax } from './reference.ts';

/**
 * Grammar differential over generated sentences (R-PARSE-9): random derivations of
 * `grammar/xychart.ebnf`, weighted by how often the corpus uses each rule, with token texts
 * drawn from the corpus. The hand-written parser must agree with the reference parser on
 * accept/reject and AST shape, and mermaid\@12 on accept/reject, but where v13 reads `vertical`
 * or `horizontal` outside the header as text (`orientationAsText`, #8529).
 */
describe('xychart grammar differential (generated sentences)', () => {
  it('agrees on generated sentences', async () => {
    const v12 = grammarV12('xychart');
    const differs = v12Differs(v12.sentence, v12Syntax);
    const compared = (text: string, accepted: boolean) =>
      orientationAsText(text) ? Promise.resolve(undefined) : differs(text, accepted);
    for (const run of await grammarCapture.sentences())
      await checkSentences({ ...run, v12: compared });
  }, 600_000);
});
