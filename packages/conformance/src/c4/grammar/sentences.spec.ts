import { describe, it } from 'vitest';
import { grammarV12, sentenceItem } from '../../grammar-capture.ts';
import { checkSentences, v12Differs } from '../../grammar-sentences.ts';
import { lexingExclusion, usesDirection } from '../d452.ts';
import { capturedLexer, grammarCapture } from './capture.ts';
import { v12Syntax } from './reference.ts';

/**
 * Grammar differential over generated sentences (R-PARSE-9): random derivations of
 * `grammar/c4.ebnf`, weighted by how often the corpus uses each rule, with token texts drawn
 * from the corpus (`capture.ts`). The hand-written parser must agree with the reference parser
 * on accept/reject and AST shape, and mermaid\@12, as captured, on accept/reject, apart from what
 * `differential.spec.ts` leaves out (D452's lexing changes; a `direction` statement, #730; v12
 * stopping for a reason beyond its syntax).
 */
describe('c4 grammar differential (generated sentences)', () => {
  it('agrees on generated sentences', async () => {
    const captured = grammarV12('c4', grammarCapture.v12);
    const v12 = v12Differs(captured.sentence, v12Syntax);
    for (const run of await grammarCapture.sentences())
      await checkSentences({
        ...run,
        v12: async (text, accepted) =>
          (await lexingExclusion(capturedLexer(captured, sentenceItem(text)), text)) !==
            undefined || usesDirection(text)
            ? undefined
            : v12(text, accepted),
      });
  }, 600_000);
});
