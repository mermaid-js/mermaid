/**
 * What packet's capture holds for the model specs beyond its corpora (#1611,
 * `capture/sources.ts`): the split field of `parity.spec.ts`'s last test.
 */
import type { ModelCapture } from '../capture/sources.ts';
import { SPLIT_FIELD } from './corpus.ts';

export const modelCapture: ModelCapture = {
  items: () => Promise.resolve([SPLIT_FIELD]),
};
