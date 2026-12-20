/**
 * What the architecture grammar specs compare with v12, for the capture (`grammar-capture.ts`):
 * the sentences `sentences.spec.ts` generates, and v12's verdict with the header it knows,
 * `architecture-beta` (`asV12Header`).
 */
import type { GrammarCapture } from '../../grammar-capture.ts';
import { architectureGateCorpus } from '../corpus.ts';
import {
  asV12Header,
  handWrittenVerdict,
  learnSentenceModel,
  NOT_LEARNT,
  referenceParser,
  referenceVerdict,
} from './reference.ts';

export const grammarCapture = {
  async sentences() {
    // `NOT_LEARNT` says why these give the sentence model no token text.
    const corpus = (await architectureGateCorpus()).filter(
      (c) => !NOT_LEARNT.some((p) => c.id.startsWith(p))
    );
    const model = learnSentenceModel(corpus.map((c) => c.source));
    return [
      {
        name: 'architecture',
        parser: referenceParser(),
        model,
        reference: referenceVerdict,
        handWritten: handWrittenVerdict,
      },
    ];
  },
  v12: { v12Header: { text: asV12Header } },
} satisfies GrammarCapture;
