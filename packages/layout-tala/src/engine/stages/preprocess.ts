// The `Preprocess` stage: Go's `(*pipeline).preprocessStage` in d2
// d2layouts/d2talalayout/internal/engine/pipeline.go (d2 411e9ce52). It runs
// placement.Prepare(p.graph), ported in `placement/stages.ts` (#1471): `loops.ComputeOffsets`
// (`loops/loops.ts`, #1471; #1476 adds the rest of loops there), `labeling.Initialize`
// (`labeling/model.ts`, #1478) and `Graph.ComputeNodeSpacing` (`layoutgraph/node-spacing.ts`).

import { placementPrepare } from '../../placement/stages.ts';
import type { StageRun } from '../pipeline.ts';

export const preprocess: StageRun | undefined = (pipeline) => {
  placementPrepare(pipeline.graph);
};
