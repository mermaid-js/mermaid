/**
 * What ER's capture holds for the accept/reject specs beyond its corpora (#1612,
 * `capture/sources.ts`): the inputs of the upstream mermaid-ascii ER goldens, whose v12 verdicts
 * `ascii/er-goldens.spec.ts` compares.
 */
import { ER_GOLDEN_GROUPS, goldenItems } from '../ascii/goldens.ts';
import type { VerdictCapture } from '../capture/sources.ts';

export const verdictCapture: VerdictCapture = {
  items: () => Promise.resolve(goldenItems(ER_GOLDEN_GROUPS)),
};
