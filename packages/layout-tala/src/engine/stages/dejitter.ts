// The `Dejitter` stage: Go's `(*pipeline).dejitterStage` in d2
// d2layouts/d2talalayout/internal/engine/pipeline.go (d2 411e9ce52). It runs
// placement.Dejitter(ctx, p.graph), whose result sets p.forceReroute. Ported in
// `placement/dejitter.ts` (#1472).

import { placementDejitter } from '../../placement/dejitter.ts';
import type { StageRun } from '../pipeline.ts';

export const dejitter: StageRun | undefined = (pipeline, ctx) => {
  pipeline.forceReroute = placementDejitter(ctx, pipeline.graph);
};
