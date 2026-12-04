/**
 * What the sequence grammar specs compare with v12, for the capture (`grammar-capture.ts`): the
 * sentences `sentences.spec.ts` generates.
 */
import type { GrammarCapture } from '../../grammar-capture.ts';
import { sequenceCorpus } from '../corpus.ts';
import {
  handWrittenVerdict,
  learnSentenceModel,
  referenceParser,
  referenceVerdict,
} from './reference.ts';

export const grammarCapture = {
  async sentences() {
    const corpus = await sequenceCorpus();
    const model = learnSentenceModel(corpus.map((c) => c.source));
    return [
      {
        name: 'sequence',
        parser: referenceParser(),
        model,
        reference: referenceVerdict,
        handWritten: handWrittenVerdict,
        sentences: 5000,
      },
    ];
  },
} satisfies GrammarCapture;
