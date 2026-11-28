// The `AlignAxes` stage: Go's `(*pipeline).alignAxes` in d2
// d2layouts/d2talalayout/internal/engine/pipeline.go (d2 411e9ce52). It runs placement.Align(ctx,
// p.graph), only when p.alignAxesNeeded, which it clears.
//
// Not ported yet (#1472): `undefined` makes the stage pass through. The ticket that ports it
// replaces `undefined` with the stage's function and changes nothing else in `engine/`.

import type { StageRun } from '../pipeline.ts';

export const alignAxes: StageRun | undefined = undefined;
