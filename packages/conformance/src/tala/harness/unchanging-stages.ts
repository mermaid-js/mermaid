// The stages for which the oracle has no evidence: in none of TALA's inputs does the stage
// change the graph JSON, a random stream offset or a pipeline flag. Looked at by running each
// input through the stage runner once: the 62 cases of `internal/testdata` at d2 411e9ce52
// (#1466), and again with its 19 benchmark inputs and the 3 Mermaid inputs of
// `mermaid/generated/` (#1477). A port of one of
// these passes the snapshot check whatever it does, so its proof is the Go unit tests ported
// with it. `stages.spec.ts` accepts a stage without a changing case only when it is listed
// here, and fails when a listed stage gets one.

import type { StageName } from '@mermaid-js/layout-tala/engine';

const NO_CASE =
  'no TALA input changes the graph at this stage; its ported Go unit tests are the proof';

export const UNCHANGING_STAGES: Partial<Record<StageName, string>> = {
  Crosshatch: NO_CASE,
  SimplifyEdgeRoutes: NO_CASE,
  ReorderDuplicates: NO_CASE,
  ShortcutEdgeRoutes: NO_CASE,
};
