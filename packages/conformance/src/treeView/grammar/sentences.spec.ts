import { describe, it } from 'vitest';
import { grammarV12 } from '../../grammar-capture.ts';
import { checkSentences, v12Differs } from '../../grammar-sentences.ts';
import { grammarCapture } from './capture.ts';
import { v12Syntax } from './reference.ts';

/**
 * Grammar differential over generated sentences (R-PARSE-9): random derivations of
 * `grammar/treeview.ebnf`, weighted by how often the corpus uses each rule, with token texts
 * drawn from the corpus (box-drawing rewrites left out, and unclosed directives: v12 cut the
 * text after them, so it is not treeView token text). The hand-written parser must agree with
 * the reference parser on accept/reject and AST shape, and mermaid\@12 on accept/reject.
 */
describe('treeView grammar differential (generated sentences)', () => {
  it('agrees on generated sentences', async () => {
    const v12 = grammarV12('treeView');
    for (const run of await grammarCapture.sentences())
      await checkSentences({ ...run, v12: v12Differs(v12.sentence, v12Syntax) });
  }, 600_000);
});
