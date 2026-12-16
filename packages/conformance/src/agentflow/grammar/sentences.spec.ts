import { describe, it } from 'vitest';
import { grammarV12 } from '../../grammar-capture.ts';
import { checkSentences, v12Differs } from '../../grammar-sentences.ts';
import { hasHeaderComment } from '../corpus.ts';
import { grammarCapture } from './capture.ts';
import { v12Syntax } from './reference.ts';

/** A lone `%` in a label: v13 reads it as text (D463), mermaid\@12.2.0 failed to lex it. */
const LONE_PERCENT = /(?<!%)%(?!%)/;

/**
 * Grammar differential over generated sentences (R-PARSE-9): random derivations of
 * `grammar/agentflow.ebnf`, weighted by how often the corpus uses each rule, with token texts
 * drawn from the corpus (`capture.ts`). The hand-written parser must agree with the reference
 * parser on accept/reject and AST shape, and mermaid\@12, as captured, on accept/reject (but for
 * D463 and D691).
 */
describe('agentflow grammar differential (generated sentences)', () => {
  it('agrees on generated sentences', async () => {
    const v12 = v12Differs(grammarV12('agentflow').sentence, v12Syntax);
    for (const run of await grammarCapture.sentences())
      await checkSentences({
        ...run,
        v12: (text, accepted) =>
          accepted && (LONE_PERCENT.test(text) || hasHeaderComment(text))
            ? Promise.resolve(undefined)
            : v12(text, accepted),
      });
  }, 600_000);
});
