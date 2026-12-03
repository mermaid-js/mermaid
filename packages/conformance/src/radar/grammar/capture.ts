/**
 * What the radar grammar specs compare with v12, for the capture (`grammar-capture.ts`): the
 * sentences `sentences.spec.ts` generates.
 */
import type { GrammarCapture } from '../../grammar-capture.ts';
import { radarGateCorpus } from '../corpus.ts';
import {
  handWrittenVerdict,
  learnSentenceModel,
  referenceParser,
  referenceVerdict,
} from './reference.ts';

export const grammarCapture = {
  async sentences() {
    // The parity exclusions are core's (see `differential.spec.ts`): no token text from them.
    const corpus = (await radarGateCorpus()).filter(
      (c) =>
        !c.id.startsWith('radar-cases/unclosed-directive') &&
        !c.id.startsWith('dev-diagrams/knsv/knsv2-03-radar.mmd')
    );
    const model = learnSentenceModel(corpus.map((c) => c.source));
    return [
      {
        name: 'radar',
        parser: referenceParser(),
        model,
        reference: referenceVerdict,
        handWritten: handWrittenVerdict,
      },
    ];
  },
} satisfies GrammarCapture;
