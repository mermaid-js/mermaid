// The `Dejitter` stage: Go's `(*pipeline).dejitterStage` in d2
// d2layouts/d2talalayout/internal/engine/pipeline.go (d2 411e9ce52). It runs
// placement.Dejitter(ctx, p.graph), whose result sets p.forceReroute.
//
// Not ported yet (#1472): `undefined` makes the stage pass through. The ticket that ports it
// replaces `undefined` with the stage's function and changes nothing else in `engine/`.

import type { StageRun } from '../pipeline.ts';

export const dejitter: StageRun | undefined = undefined;
