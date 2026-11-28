// The `Normalize` stage: Go's `(*pipeline).normalizeStage` in d2
// d2layouts/d2talalayout/internal/engine/pipeline.go (d2 411e9ce52). It runs
// placement.Normalize(p.graph). Ported in
// `placement/stages.ts` (#1472).

import { placementNormalize } from '../../placement/stages.ts';
import type { StageRun } from '../pipeline.ts';

export const normalize: StageRun | undefined = (pipeline) => {
  placementNormalize(pipeline.graph);
};
