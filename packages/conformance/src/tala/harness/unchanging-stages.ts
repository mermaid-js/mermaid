// The stages for which the oracle has no evidence: in none of TALA's own cases (the 62 of
// `internal/testdata` at d2 411e9ce52, each run through the stage runner once to look) does
// the stage change the graph JSON, a random stream offset or a pipeline flag. A port of one of
// these passes the snapshot check whatever it does, so its proof is the Go unit tests ported
// with it. `stages.spec.ts` accepts a stage without a changing case only when it is listed
// here, and fails when a listed stage gets one.

import type { StageName } from '@mermaid-js/layout-tala/engine';

const NO_CASE =
  "no case of TALA's testdata changes the graph at this stage; its ported Go unit tests are the proof";

export const UNCHANGING_STAGES: Partial<Record<StageName, string>> = {
  Crosshatch: NO_CASE,
  SimplifyEdgeRoutes: NO_CASE,
  ReorderDuplicates: NO_CASE,
  ShortcutEdgeRoutes: NO_CASE,
};
