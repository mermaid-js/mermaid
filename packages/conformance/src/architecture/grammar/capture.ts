/**
 * What the architecture grammar specs compare with v12, for the capture (`grammar-capture.ts`):
 * the sentences `sentences.spec.ts` generates, and v12's verdict with the header it knows,
 * `architecture-beta` (`asV12Header`).
 */
import type { GrammarCapture } from '../../grammar-capture.ts';
import { architectureGateCorpus } from '../corpus.ts';
import {
  asV12Header,
  EXCLUDED,
  handWrittenVerdict,
  learnSentenceModel,
  referenceParser,
  referenceVerdict,
} from './reference.ts';

export const grammarCapture = {
  async sentences() {
    // The parity exclusions are core's (see `differential.spec.ts`): no token text from them.
    const corpus = (await architectureGateCorpus()).filter(
      (c) => !EXCLUDED.some((p) => c.id.startsWith(p))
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
