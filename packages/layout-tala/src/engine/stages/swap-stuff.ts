// The `SwapStuff` stage: Go's `(*pipeline).swapNodesStage` in d2
// d2layouts/d2talalayout/internal/engine/pipeline.go (d2 411e9ce52). It runs placement.Swap(ctx,
// p.graph). Ported in
// `placement/stages.ts` and `placement/swap.ts` (#1472).

import { placementSwap } from '../../placement/stages.ts';
import type { StageRun } from '../pipeline.ts';

export const swapStuff: StageRun | undefined = (pipeline, ctx) => {
  placementSwap(ctx, pipeline.graph);
};
