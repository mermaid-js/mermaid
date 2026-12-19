/**
 * What the ER grammar specs compare with v12, for the capture (`grammar-capture.ts`): the
 * differential's corpus (`./corpus.ts`) and the sentences `sentences.spec.ts` generates.
 */
import type { GrammarCapture } from '../../grammar-capture.ts';
import { erCorpus } from './corpus.ts';
import {
  handWrittenVerdict,
  learnSentenceModel,
  referenceParser,
  referenceVerdict,
} from './reference.ts';

export const grammarCapture = {
  corpus: erCorpus,
  async sentences() {
    const corpus = await erCorpus();
    const model = learnSentenceModel(corpus.map((c) => c.source));
    return [
      {
        name: 'ER',
        parser: referenceParser(),
        model,
        reference: referenceVerdict,
        handWritten: handWrittenVerdict,
        syntaxOnly: true,
      },
    ];
  },
} satisfies GrammarCapture;
