/**
 * What the gitgraph grammar specs compare with v12, for the capture (`grammar-capture.ts`): the
 * sentences `sentences.spec.ts` generates.
 */
import type { GrammarCapture } from '../../grammar-capture.ts';
import { gitGraphGateCorpus } from '../corpus.ts';
import {
  handWrittenVerdict,
  learnSentenceModel,
  referenceParser,
  referenceVerdict,
} from './reference.ts';

export const grammarCapture = {
  async sentences() {
    // Unclosed directives are core's (see `differential.spec.ts`): no token text from them.
    const corpus = (await gitGraphGateCorpus()).filter(
      (c) => !c.id.startsWith('unclosed directive ')
    );
    const model = learnSentenceModel(corpus.map((c) => c.source));
    return [
      {
        name: 'gitGraph',
        parser: referenceParser(),
        model,
        reference: referenceVerdict,
        handWritten: handWrittenVerdict,
      },
    ];
  },
} satisfies GrammarCapture;
