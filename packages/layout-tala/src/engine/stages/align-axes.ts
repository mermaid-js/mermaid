// The `AlignAxes` stage: Go's `(*pipeline).alignAxes` in d2
// d2layouts/d2talalayout/internal/engine/pipeline.go (d2 411e9ce52). It runs placement.Align(ctx,
// p.graph), only when p.alignAxesNeeded, which it clears. Ported in
// `placement/stages.ts` and `placement/alignment.ts` (#1472).

import { placementAlign } from '../../placement/stages.ts';
import type { StageRun } from '../pipeline.ts';

export const alignAxes: StageRun | undefined = (pipeline, ctx) => {
  if (!pipeline.alignAxesNeeded) return;
  pipeline.alignAxesNeeded = false;
  placementAlign(ctx, pipeline.graph);
};
