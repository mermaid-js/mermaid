// The `CleanupStuff` stage: Go's `(*pipeline).cleanupGroupsStage` in d2
// d2layouts/d2talalayout/internal/engine/pipeline.go (d2 411e9ce52). It runs
// grouping.Cleanup(p.graph).
//
// Not ported yet (#1473): `undefined` makes the stage pass through. The ticket that ports it
// replaces `undefined` with the stage's function and changes nothing else in `engine/`.

import type { StageRun } from '../pipeline.ts';

export const cleanupStuff: StageRun | undefined = undefined;
