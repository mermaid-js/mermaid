// The `Prescale` stage: Go's `(*pipeline).prescaleStage` in d2
// d2layouts/d2talalayout/internal/engine/pipeline.go (d2 411e9ce52). It runs
// placement.Prescale(p.graph), ported in `placement/stages.ts` (#1471).

import { placementPrescale } from '../../placement/stages.ts';
import type { StageRun } from '../pipeline.ts';

export const prescale: StageRun | undefined = (pipeline) => {
  placementPrescale(pipeline.graph);
};
