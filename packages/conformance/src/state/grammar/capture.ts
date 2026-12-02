/**
 * What the state grammar specs compare with v12, for the capture (`grammar-capture.ts`): the
 * sentences `sentences.spec.ts` generates.
 */
import type { GrammarCapture } from '../../grammar-capture.ts';
import { stateCorpus } from './corpus.ts';
import {
  handWrittenVerdict,
  learnSentenceModel,
  referenceParser,
  referenceVerdict,
} from './reference.ts';

export const grammarCapture = {
  async sentences() {
    const corpus = await stateCorpus();
    const model = learnSentenceModel(corpus.map((c) => c.source));
    return [
      {
        name: 'state',
        parser: referenceParser(),
        model,
        reference: referenceVerdict,
        handWritten: handWrittenVerdict,
        syntaxOnly: true,
      },
    ];
  },
} satisfies GrammarCapture;
