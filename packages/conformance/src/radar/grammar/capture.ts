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
    // The dev diagram is core's to reject (see `differential.spec.ts`): no token text from it.
    // Unclosed directives stay out of the sentence model: v12 cut the text after them (D877),
    // so it is not radar token text, and the captured sentences stay as they were.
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
