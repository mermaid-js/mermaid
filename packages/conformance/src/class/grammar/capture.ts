/**
 * What the class grammar differential compares with v12, for the capture
 * (`grammar-capture.ts`): its corpus (`./corpus.ts`), part of which the parity corpus lacks.
 */
import type { GrammarCapture } from '../../grammar-capture.ts';
import { classCorpus } from './corpus.ts';

export const grammarCapture = { corpus: classCorpus } satisfies GrammarCapture;
