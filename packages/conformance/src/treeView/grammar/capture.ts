/**
 * What the treeView grammar specs compare with v12, for the capture (`grammar-capture.ts`): the
 * sentences `sentences.spec.ts` generates.
 */
import type { GrammarCapture } from '../../grammar-capture.ts';
import { treeViewGateCorpus } from '../corpus.ts';
import {
  handWrittenVerdict,
  learnSentenceModel,
  referenceParser,
  referenceVerdict,
} from './reference.ts';

export const grammarCapture = {
  async sentences() {
    // Unclosed directives stay out of the sentence model: v12 cut the text after them (D877),
    // so they are not treeView token text, and the captured sentences stay as they were.
    const corpus = (await treeViewGateCorpus()).filter(
      (c) => !c.id.startsWith('treeView-cases/unclosed-directive')
    );
    const model = learnSentenceModel(corpus.map((c) => c.source));
    return [
      {
        name: 'treeView',
        parser: referenceParser(),
        model,
        reference: referenceVerdict,
        handWritten: handWrittenVerdict,
      },
    ];
  },
} satisfies GrammarCapture;
