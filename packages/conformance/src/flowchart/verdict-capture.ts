/**
 * What flowchart's capture holds for the accept/reject specs beyond its corpora (#1612,
 * `capture/sources.ts`): the inputs of the mermaid-ascii flowchart goldens, whose v12 verdicts
 * `ascii-fixtures.spec.ts` compares.
 */
import { FLOWCHART_GOLDEN_GROUPS, goldenItems } from '../ascii/goldens.ts';
import type { VerdictCapture } from '../capture/sources.ts';

export const verdictCapture: VerdictCapture = {
  items: () => Promise.resolve(goldenItems(FLOWCHART_GOLDEN_GROUPS)),
};
