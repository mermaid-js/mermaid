/**
 * What the kanban grammar specs compare with v12, for the capture (`grammar-capture.ts`): the
 * sentences `sentences.spec.ts` generates, and v12's verdict with each acc statement, which v12
 * read as an item (D742), as a placeholder item (`acc-divergence.ts`).
 */
import type { GrammarCapture } from '../../grammar-capture.ts';
import { withPlaceholders } from '../acc-divergence.ts';
import { kanbanCases, kanbanCorpus } from '../corpus.ts';
import {
  handWrittenVerdict,
  learnSentenceModel,
  referenceParser,
  referenceVerdict,
} from './reference.ts';

/** A leading front-matter block. */
const FRONT_MATTER = /^---\r?\n[\s\S]*?\r?\n---\r?\n/;

export const grammarCapture = {
  async sentences() {
    // Each body once: the baselines repeat one board per theme (#459), which would weight its
    // rules eleven times over.
    const corpus = [...(await kanbanCorpus()), ...kanbanCases()];
    const bodies = new Set(corpus.map((c) => c.source.replace(FRONT_MATTER, '')));
    const model = learnSentenceModel([...bodies]);
    return [
      {
        name: 'kanban',
        parser: referenceParser(),
        model,
        reference: referenceVerdict,
        handWritten: handWrittenVerdict,
      },
    ];
  },
  v12: { placeholders: { text: (source: string) => withPlaceholders(source) } },
} satisfies GrammarCapture;
