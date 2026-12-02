/**
 * What the cynefin grammar specs compare with v12, for the capture (`grammar-capture.ts`): the
 * sentences `sentences.spec.ts` generates.
 */
import type { GrammarCapture } from '../../grammar-capture.ts';
import { cynefinGateCorpus } from '../corpus.ts';
import {
  handWrittenVerdict,
  learnSentenceModel,
  referenceParser,
  referenceVerdict,
} from './reference.ts';

export const grammarCapture = {
  async sentences() {
    // Unclosed directives are core's (see `differential.spec.ts`): no token text from them.
    const corpus = (await cynefinGateCorpus()).filter(
      (c) => !c.id.startsWith('cynefin-cases/unclosed-directive-')
    );
    const model = learnSentenceModel(corpus.map((c) => c.source));
    return [
      {
        name: 'cynefin',
        parser: referenceParser(),
        model,
        reference: referenceVerdict,
        handWritten: handWrittenVerdict,
      },
    ];
  },
} satisfies GrammarCapture;
