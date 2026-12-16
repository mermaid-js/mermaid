import { describe, it } from 'vitest';
import { grammarV12, sentenceItem } from '../../grammar-capture.ts';
import { checkSentences } from '../../grammar-sentences.ts';
import { capturedOracles, grammarCapture } from './capture.ts';
import { v12Disagrees } from './reference.ts';

/**
 * Grammar differential over generated sentences (R-PARSE-9): random derivations of
 * `grammar/requirement.ebnf`, weighted by how often the corpus uses each rule, with token texts
 * drawn from the corpus (`capture.ts`). The hand-written parser must agree with the reference
 * parser on accept/reject and AST shape, and mermaid\@12 (with D431's and D432's lexer rules),
 * as captured, on accept/reject, except where `v12Disagrees` says.
 */
describe('requirement grammar differential (generated sentences)', () => {
  it('agrees on generated sentences', async () => {
    const v12 = grammarV12('requirement', grammarCapture.v12);
    for (const run of await grammarCapture.sentences())
      await checkSentences({
        ...run,
        v12: (text, accepted) => {
          const { decided, plain } = capturedOracles(v12, sentenceItem(text));
          return v12Disagrees(text, accepted, decided, plain);
        },
      });
  }, 600_000);
});
