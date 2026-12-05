/**
 * What railroad's capture holds for the model specs beyond its corpora (#1611,
 * `capture/sources.ts`): `fuzz.spec.ts`'s default run, every notation's generated inputs, and the
 * hand-written cases of `language-hints.spec.ts`.
 */
import type { ModelCapture } from '../capture/sources.ts';
import type { CorpusItem } from '../types.ts';
import { railroadCorpus } from './corpus.ts';
import { FUZZ_DEFAULTS, FUZZ_NOTATIONS, fuzzItems } from './fuzz.ts';
import { HINT_CASES, hintItem } from './language-hints.ts';

export const modelCapture: ModelCapture = {
  async items(): Promise<CorpusItem[]> {
    const all = (await railroadCorpus()).map((c) => c.source);
    const { count, seed } = FUZZ_DEFAULTS;
    return [
      ...FUZZ_NOTATIONS.flatMap((n) => fuzzItems(n, all, count, seed)),
      ...HINT_CASES.map(([header, body]) => hintItem(header, body)),
    ];
  },
};
