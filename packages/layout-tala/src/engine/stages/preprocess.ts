// The `Preprocess` stage: Go's `(*pipeline).preprocessStage` in d2
// d2layouts/d2talalayout/internal/engine/pipeline.go (d2 411e9ce52). It runs
// placement.Prepare(p.graph).
//
// `placement.Prepare` calls `loops.ComputeOffsets` (loops, #1476), `labeling.Initialize`
// (labeling, #1478) and `Graph.ComputeNodeSpacing`. #1471 ports the stage and what of those
// two packages it calls, each in the file named after its Go file, so #1476 and #1478 add to
// those files and do not port them again.
//
// Not ported yet (#1471): `undefined` makes the stage pass through. The ticket that ports it
// replaces `undefined` with the stage's function and changes nothing else in `engine/`.

import type { StageRun } from '../pipeline.ts';

export const preprocess: StageRun | undefined = undefined;
