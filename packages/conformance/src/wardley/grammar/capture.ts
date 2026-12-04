/**
 * What the wardley grammar specs compare with v12, for the capture (`grammar-capture.ts`): the
 * sentences `sentences.spec.ts` generates.
 */
import type { GrammarCapture } from '../../grammar-capture.ts';
import { wardleyGateCorpus } from '../corpus.ts';
import {
  UNCLOSED_DIRECTIVES,
  handWrittenVerdict,
  learnSentenceModel,
  referenceParser,
  referenceVerdict,
} from './reference.ts';

export const grammarCapture = {
  async sentences() {
    // Unclosed directives stay out of the sentence model: v12 cut the text after them (D877),
    // so they are not wardley token text, and the captured sentences stay as they were.
    const corpus = (await wardleyGateCorpus()).filter(
      (c) => !UNCLOSED_DIRECTIVES.some((p) => c.id.startsWith(p))
    );
    const model = learnSentenceModel(corpus.map((c) => c.source));
    return [
      {
        name: 'wardley',
        parser: referenceParser(),
        model,
        reference: referenceVerdict,
        handWritten: handWrittenVerdict,
      },
    ];
  },
} satisfies GrammarCapture;
