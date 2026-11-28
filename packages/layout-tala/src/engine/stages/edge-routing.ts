// The `EdgeRouting` stage: Go's `(*pipeline).edgeRoutingStage` in d2
// d2layouts/d2talalayout/internal/engine/pipeline.go (d2 411e9ce52). It runs p.runGraphRouting(ctx,
// nil), which calls routing.RouteGraph and sets p.edgeRoutingComplete.
//
// Not ported yet (#1476): `undefined` makes the stage pass through. The ticket that ports it
// replaces `undefined` with the stage's function and changes nothing else in `engine/`.

import type { StageRun } from '../pipeline.ts';

export const edgeRouting: StageRun | undefined = undefined;
