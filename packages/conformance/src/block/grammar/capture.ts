/**
 * What the block grammar specs compare with v12, for the capture (`grammar-capture.ts`): the
 * sentences `sentences.spec.ts` generates, and v12's verdict with each markdown string written
 * as a string (`withoutMarkdownStrings`, #1401).
 */
import type { GrammarCapture } from '../../grammar-capture.ts';
import { blockSyntaxCorpus } from '../corpus.ts';
import {
  handWrittenVerdict,
  learnSentenceModel,
  referenceParser,
  referenceVerdict,
  withoutMarkdownStrings,
} from './reference.ts';

export const grammarCapture = {
  async sentences() {
    const corpus = await blockSyntaxCorpus();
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
  v12: { markdownStripped: { text: withoutMarkdownStrings } },
} satisfies GrammarCapture;
