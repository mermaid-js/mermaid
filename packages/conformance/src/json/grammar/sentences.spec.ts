import { describe, it } from 'vitest';
import { checkSentences } from '../../grammar-sentences.ts';
import { jsonCorpus } from '../corpus.ts';
import {
  handWrittenVerdict,
  learnSentenceModel,
  referenceParser,
  referenceVerdict,
} from './reference.ts';

/**
 * Grammar differential over generated sentences (R-PARSE-9): random derivations of
 * `grammar/json.ebnf`, weighted by how often the corpus uses each rule, with token texts drawn
 * from the corpus. The hand-written parser must agree with the reference parser on accept/reject
 * and AST shape. v12 has no JSON diagram (D793), so it is not compared.
 */
describe('json grammar differential (generated sentences)', () => {
  it('agrees on generated sentences', async () => {
    const model = learnSentenceModel((await jsonCorpus()).map((c) => c.source));
    await checkSentences({
      name: 'json',
      parser: referenceParser(),
      model,
      reference: referenceVerdict,
      handWritten: handWrittenVerdict,
    });
  }, 600_000);
});
