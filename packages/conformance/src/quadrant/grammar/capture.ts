/**
 * What the quadrant grammar specs compare with v12, for the capture (`grammar-capture.ts`): the
 * sentences `sentences.spec.ts` generates.
 */
import type { GrammarCapture } from '../../grammar-capture.ts';
import { quadrantGateCorpus } from '../corpus.ts';
import {
  handWrittenVerdict,
  learnSentenceModel,
  referenceParser,
  referenceVerdict,
} from './reference.ts';

export const grammarCapture = {
  async sentences() {
    // The sentence model is learnt without the case that joined the gate with D883 (v12 cut
    // the text after its unclosed `%%{`), so the captured sentences stay as they were.
    const joined = 'quadrant-cases/unclosed-directive';
    const corpus = (await quadrantGateCorpus()).filter(
      (c) => c.id !== joined && c.id !== `${joined} (commented)`
    );
    const model = learnSentenceModel(corpus.map((c) => c.source));
    return [
      {
        name: 'quadrant',
        parser: referenceParser(),
        model,
        reference: referenceVerdict,
        handWritten: handWrittenVerdict,
        // A refused style rejects the text anyway (v12's DB, not its grammar).
        syntaxOnly: true,
      },
    ];
  },
} satisfies GrammarCapture;
