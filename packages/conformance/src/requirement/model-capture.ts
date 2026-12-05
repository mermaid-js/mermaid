/**
 * What requirement's capture holds for the model specs beyond its corpora (#1611,
 * `capture/sources.ts`): v12's verdict and model of every requirement source with D431's and
 * D432's lexer rules applied to v12's lexer (`decidedOracle`), which `parity.spec.ts` compares
 * with, under the setting {@link DECIDED}.
 */
import type { ModelCapture } from '../capture/sources.ts';
import { DECIDED, decidedOracle } from './corpus.ts';
import { requirementAdapter } from './v13.ts';

export const modelCapture: ModelCapture = {
  settings: [
    {
      of: (item) => (requirementAdapter.detect(item.source) ? DECIDED : undefined),
      oracle: () => decidedOracle(),
    },
  ],
};
