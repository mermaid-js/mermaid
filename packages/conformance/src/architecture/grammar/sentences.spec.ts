import { describe, it } from 'vitest';
import { checkSentences, v12Differs } from '../../grammar-sentences.ts';
import { loadOracle } from '../../oracle.ts';
import { architectureGateCorpus } from '../corpus.ts';
import {
  asV12Header,
  EXCLUDED,
  handWrittenVerdict,
  learnSentenceModel,
  referenceParser,
  referenceVerdict,
  v12Syntax,
} from './reference.ts';

/**
 * Grammar differential over generated sentences (R-PARSE-9): random derivations of
 * `grammar/architecture.ebnf`, weighted by how often the corpus uses each rule, with token texts drawn
 * from the corpus (the parity exclusions left out). The hand-written parser must agree with the reference parser on
 * accept/reject and AST shape, and mermaid\@12 on accept/reject.
 */
describe('architecture grammar differential (generated sentences)', () => {
  it('agrees on generated sentences', async () => {
    // The parity exclusions are core's (see `differential.spec.ts`): no token text from them.
    const corpus = (await architectureGateCorpus()).filter(
      (c) => !EXCLUDED.some((p) => c.id.startsWith(p))
    );
    const model = learnSentenceModel(corpus.map((c) => c.source));
    const v12 = v12Differs(await loadOracle(), v12Syntax);
    await checkSentences({
      name: 'architecture',
      parser: referenceParser(),
      model,
      reference: referenceVerdict,
      handWritten: handWrittenVerdict,
      v12: (text, accepted) => v12(asV12Header(text), accepted),
    });
  }, 600_000);
});
