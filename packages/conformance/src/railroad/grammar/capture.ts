/**
 * What the railroad grammar specs compare with v12, for the capture (`grammar-capture.ts`): the
 * sentences `sentences.spec.ts` generates, one run per notation.
 */
import type { GrammarCapture, SentenceRun } from '../../grammar-capture.ts';
import { notationOf, railroadGateCorpus } from '../corpus.ts';
import { NOTATIONS } from './railroad-grammar.ts';
import type { RailroadNotation } from '@mermaid-js/diagram-railroad/testing';
import {
  handWrittenVerdict,
  learnSentenceModel,
  referenceParser,
  referenceVerdict,
} from './reference.ts';

/** The sentence run of one notation. */
async function railroadSentences(notation: RailroadNotation): Promise<SentenceRun> {
  // Unclosed directives stay out of the sentence model: v12 cut the text after them (D880),
  // so it is not railroad token text, and the captured sentences stay as they were.
  const corpus = (await railroadGateCorpus()).filter(
    (c) =>
      !/^railroad-cases\/(?:unclosed-directive|directive-in-line-unclosed)/.test(c.id) &&
      notationOf(c.source) === notation
  );
  const model = learnSentenceModel(
    notation,
    corpus.map((c) => c.source)
  );
  return {
    name: `railroad ${notation}`,
    parser: referenceParser(notation),
    model,
    reference: (text) => referenceVerdict(notation, text),
    handWritten: (text) => handWrittenVerdict(notation, text),
    sentences: 1500,
  };
}

export const grammarCapture = {
  sentences: () => Promise.all(NOTATIONS.map(railroadSentences)),
} satisfies GrammarCapture;
