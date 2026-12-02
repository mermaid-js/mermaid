import { describe, it } from 'vitest';
import { grammarV12, sentenceItem } from '../../grammar-capture.ts';
import { checkSentences, v12Differs } from '../../grammar-sentences.ts';
import { grammarCapture } from './capture.ts';
import { v12Syntax } from './reference.ts';

/**
 * Grammar differential over generated sentences (R-PARSE-9): random derivations of
 * `grammar/architecture.ebnf`, weighted by how often the corpus uses each rule, with token texts
 * drawn from the corpus (the parity exclusions left out; `capture.ts`). The hand-written parser
 * must agree with the reference parser on accept/reject and AST shape, and mermaid\@12, as
 * captured, on accept/reject.
 */
describe('architecture grammar differential (generated sentences)', () => {
  it('agrees on generated sentences', async () => {
    const v12 = grammarV12('architecture', grammarCapture.v12);
    const verdict = (text: string) => v12.verdict(sentenceItem(text), 'v12Header');
    for (const run of await grammarCapture.sentences())
      await checkSentences({ ...run, v12: v12Differs(verdict, v12Syntax) });
  }, 600_000);
});
