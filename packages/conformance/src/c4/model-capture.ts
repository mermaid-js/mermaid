/**
 * What C4's capture holds for the model specs beyond its corpora (#1611,
 * `capture/sources.ts`): the gate variants `parity.spec.ts` compares, under their `c4-gate/` ids.
 */
import type { ModelCapture } from '../capture/sources.ts';
import { c4ParityCorpus } from './corpus.ts';

export const modelCapture: ModelCapture = { items: c4ParityCorpus };
