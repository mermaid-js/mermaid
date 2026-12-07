/**
 * What the agentflow grammar specs compare with v12, for the capture (`grammar-capture.ts`): the
 * sentences `sentences.spec.ts` generates.
 */
import type { GrammarCapture } from '../../grammar-capture.ts';
import { agentflowCases, agentflowCorpus } from '../corpus.ts';
import {
  handWrittenVerdict,
  learnSentenceModel,
  referenceParser,
  referenceVerdict,
} from './reference.ts';

export const grammarCapture = {
  async sentences() {
    const corpus = [...(await agentflowCorpus()), ...agentflowCases()];
    const model = learnSentenceModel(corpus.map((c) => c.source));
    return [
      {
        name: 'agentflow',
        parser: referenceParser(),
        model,
        reference: referenceVerdict,
        handWritten: handWrittenVerdict,
        syntaxOnly: true,
        // Many sentences must be in the language, or the test only checks rejections. About half
        // are: corpus texts drawn for one token often lex as others once joined.
        minAccepted: 0.4,
      },
    ];
  },
} satisfies GrammarCapture;
