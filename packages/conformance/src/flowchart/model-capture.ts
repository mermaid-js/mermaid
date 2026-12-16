/**
 * What flowchart's capture holds for the model specs beyond its corpora (#1611,
 * `capture/sources.ts`): the model capturer's self-check sources (`capture/self-check.ts`), the
 * examples of `fuzz/decided.spec.ts` and the sources of `shape-data-labels.spec.ts`. Those two
 * specs are not a type's own; their sources are flowchart (and one agentflow), so they are
 * captured here.
 */
import { SELF_CHECK } from '../capture/self-check.ts';
import type { ModelCapture } from '../capture/sources.ts';
import { FUZZ_DECISIONS } from '../fuzz/decided.ts';
import { SHAPE_DATA_LABEL_ITEMS } from '../shape-data-labels-cases.ts';

export const modelCapture: ModelCapture = {
  items: () =>
    Promise.resolve([
      ...SELF_CHECK.map(({ id, source }) => ({ id, source })),
      ...FUZZ_DECISIONS.map(({ id, source }) => ({ id, source })),
      ...SHAPE_DATA_LABEL_ITEMS,
    ]),
};
