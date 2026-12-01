// Mermaid's own code, under the MIT License: see the repository's LICENSE.

// The stages for which the oracle has no pipeline evidence: in no input run through the stage
// runner does the stage change the graph JSON, a random stream offset or a pipeline flag. A
// port of one of these passes the snapshot check whatever it does, so its proof is elsewhere.
// `stages.spec.ts` accepts a stage without a changing case (a stage case or a compact record)
// only when it is listed here, and fails when a listed stage gets one.
//
// `ShortcutEdgeRoutes` changes nothing in TALA's 84 inputs (62 testdata cases, 19 benchmark
// inputs, 3 Mermaid inputs) nor in 3,000 random inputs run through Go's pipeline (review of
// #1501). Its proof is its ported Go unit tests and Go's results on built graphs
// (`generated/routing/postprocess-built.json`). `Crosshatch`, `SimplifyEdgeRoutes` and
// `ReorderDuplicates` were listed until #1477 found random inputs in which they change
// (`generated/postprocess/`).

import type { StageName } from '@mermaid-js/layout-tala/engine';

export const UNCHANGING_STAGES: Partial<Record<StageName, string>> = {
  ShortcutEdgeRoutes:
    "no pipeline input changes the graph at this stage; its ported Go unit tests and Go's results on built graphs are the proof",
};
