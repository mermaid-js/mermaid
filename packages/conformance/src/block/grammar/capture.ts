/**
 * What the block grammar specs compare with v12, for the capture (`grammar-capture.ts`): the
 * sentences `sentences.spec.ts` generates, and v12's verdict on each source without what
 * only v13 takes (`asV12Syntax`: markdown strings, #1401, and `accTitle`/`accDescr`, #6524).
 */
import type { GrammarCapture } from '../../grammar-capture.ts';
import { blockGateCorpus, UNCLOSED } from '../corpus.ts';
import {
  asV12Syntax,
  handWrittenVerdict,
  learnSentenceModel,
  referenceParser,
  referenceVerdict,
} from './reference.ts';

export const grammarCapture = {
  async sentences() {
    // Unclosed directives stay out of the sentence model: v12 cut the text after them (D884),
    // so they are not block token text, and the captured sentences stay as they were.
    const corpus = (await blockGateCorpus()).filter((c) => !c.id.startsWith(UNCLOSED));
    const model = learnSentenceModel(corpus.map((c) => c.source));
    return [
      {
        name: 'block',
        parser: referenceParser(),
        model,
        reference: referenceVerdict,
        handWritten: handWrittenVerdict,
      },
    ];
  },
  v12: { markdownStripped: { text: asV12Syntax } },
} satisfies GrammarCapture;
