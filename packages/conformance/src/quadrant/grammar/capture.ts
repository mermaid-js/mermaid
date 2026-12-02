/**
 * What the quadrant grammar specs compare with v12, for the capture (`grammar-capture.ts`): the
 * sentences `sentences.spec.ts` generates.
 */
import type { GrammarCapture } from '../../grammar-capture.ts';
import { quadrantGateCorpus } from '../corpus.ts';
import {
  handWrittenVerdict,
  preprocessDiffers,
  learnSentenceModel,
  referenceParser,
  referenceVerdict,
} from './reference.ts';

export const grammarCapture = {
  async sentences() {
    const corpus = await quadrantGateCorpus();
    const model = learnSentenceModel(corpus.map((c) => c.source));
    return [
      {
        name: 'quadrant',
        parser: referenceParser(),
        model,
        reference: referenceVerdict,
        handWritten: handWrittenVerdict,
        // An unclosed `%%{` cuts the rest of v12's text only (`divergences/`).
        skip: preprocessDiffers,
        // A refused style rejects the text anyway (v12's DB, not its grammar).
        syntaxOnly: true,
      },
    ];
  },
} satisfies GrammarCapture;
