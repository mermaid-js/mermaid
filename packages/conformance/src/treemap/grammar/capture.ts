/**
 * What the treemap grammar specs compare with v12, for the capture (`grammar-capture.ts`): the
 * sentences `sentences.spec.ts` generates.
 */
import type { GrammarCapture } from '../../grammar-capture.ts';
import { treemapGateCorpus } from '../corpus.ts';
import {
  handWrittenVerdict,
  learnSentenceModel,
  referenceParser,
  referenceVerdict,
} from './reference.ts';

export const grammarCapture = {
  async sentences() {
    // The parity exclusions are core's (see `differential.spec.ts`): no token text from them.
    const corpus = (await treemapGateCorpus()).filter(
      (c) => !c.id.startsWith('treemap-cases/unclosed-directive')
    );
    const model = learnSentenceModel(corpus.map((c) => c.source));
    return [
      {
        name: 'treemap',
        parser: referenceParser(),
        model,
        reference: referenceVerdict,
        handWritten: handWrittenVerdict,
      },
    ];
  },
} satisfies GrammarCapture;
