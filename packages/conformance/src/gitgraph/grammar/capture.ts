/**
 * What the gitgraph grammar specs compare with v12, for the capture (`grammar-capture.ts`): the
 * sentences `sentences.spec.ts` generates.
 */
import type { GrammarCapture } from '../../grammar-capture.ts';
import { CLICKS, gitGraphGateCorpus } from '../corpus.ts';
import {
  handWrittenVerdict,
  learnSentenceModel,
  referenceParser,
  referenceVerdict,
} from './reference.ts';

export const grammarCapture = {
  async sentences() {
    // Unclosed directives stay out of the sentence model: v12 cut the text after them (D884),
    // so they are not gitGraph token text, and the captured sentences stay as they were.
    const corpus = (await gitGraphGateCorpus()).filter(
      (c) => !c.id.startsWith('unclosed directive ')
    );
    const model = learnSentenceModel([...corpus, ...CLICKS].map((c) => c.source));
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
