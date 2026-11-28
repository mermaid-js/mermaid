// The `Crosshatch` stage: Go's `(*pipeline).crosshatchStage` in d2
// d2layouts/d2talalayout/internal/engine/pipeline.go (d2 411e9ce52). It runs
// routing.Crosshatch(ctx, p.graph) (`routing/coordinator-crosshatch.ts`, #1477): a cluster's
// external edges that share a member's port become straight lines between node borders.

import { routingCrosshatch as routeCrosshatch } from '../../routing/coordinator-crosshatch.ts';
import type { StageRun } from '../pipeline.ts';

export const crosshatch: StageRun | undefined = (pipeline) => {
  routeCrosshatch(pipeline.graph);
};
