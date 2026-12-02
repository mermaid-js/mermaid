/**
 * What the eventmodeling grammar specs compare with v12, for the capture (`grammar-capture.ts`): the
 * sentences `sentences.spec.ts` generates.
 */
import type { GrammarCapture } from '../../grammar-capture.ts';
import { eventModelingGateCorpus } from '../corpus.ts';
import {
  EXCLUDED,
  handWrittenVerdict,
  learnSentenceModel,
  referenceParser,
  referenceVerdict,
} from './reference.ts';

export const grammarCapture = {
  async sentences() {
    // The parity exclusions are core's (see `differential.spec.ts`): no token text from them.
    const corpus = (await eventModelingGateCorpus()).filter(
      (c) => !EXCLUDED.some((p) => c.id.startsWith(p))
    );
    const model = learnSentenceModel(corpus.map((c) => c.source));
    return [
      {
        name: 'eventmodeling',
        parser: referenceParser(),
        model,
        reference: referenceVerdict,
        handWritten: handWrittenVerdict,
      },
    ];
  },
} satisfies GrammarCapture;
