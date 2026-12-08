/**
 * What the info grammar specs compare with v12, for the capture (`grammar-capture.ts`): the
 * sentences `sentences.spec.ts` generates.
 */
import type { GrammarCapture } from '../../grammar-capture.ts';
import { infoGateCorpus, UNCLOSED_DIRECTIVE } from '../corpus.ts';
import {
  handWrittenVerdict,
  learnSentenceModel,
  referenceParser,
  referenceVerdict,
} from './reference.ts';

export const grammarCapture = {
  async sentences() {
    // Unclosed directives stay out of the sentence model: v12 cut the text after them (D884),
    // so they are not info token text, and the captured sentences stay as they were.
    const corpus = (await infoGateCorpus()).filter((c) => !c.id.startsWith(UNCLOSED_DIRECTIVE));
    const model = learnSentenceModel(corpus.map((c) => c.source));
    return [
      {
        name: 'info',
        parser: referenceParser(),
        model,
        reference: referenceVerdict,
        handWritten: handWrittenVerdict,
      },
    ];
  },
} satisfies GrammarCapture;
