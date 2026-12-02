/**
 * What the xychart grammar specs compare with v12, for the capture (`grammar-capture.ts`): the
 * sentences `sentences.spec.ts` generates.
 */
import type { GrammarCapture } from '../../grammar-capture.ts';
import { xyChartGateCorpus } from '../corpus.ts';
import {
  handWrittenVerdict,
  learnSentenceModel,
  referenceParser,
  referenceVerdict,
} from './reference.ts';

export const grammarCapture = {
  async sentences() {
    const corpus = await xyChartGateCorpus();
    const model = learnSentenceModel(corpus.map((c) => c.source));
    return [
      {
        name: 'xychart',
        parser: referenceParser(),
        model,
        reference: referenceVerdict,
        handWritten: handWrittenVerdict,
        syntaxOnly: true,
      },
    ];
  },
} satisfies GrammarCapture;
