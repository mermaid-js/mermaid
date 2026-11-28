// The `SimplifyEdgeRoutes` stage: Go's `(*pipeline).simplifyEdgeRoutes` in d2
// d2layouts/d2talalayout/internal/engine/pipeline.go (d2 411e9ce52). It runs
// routing.SimplifyEdgeRoutes (`routing/edge-simplify.ts`, #1477). No case of TALA's testdata
// changes the graph at this stage; its ported Go unit tests are the proof.

import { routingSimplifyEdgeRoutes as simplify } from '../../routing/edge-simplify.ts';
import type { StageRun } from '../pipeline.ts';

export const simplifyEdgeRoutes: StageRun | undefined = (pipeline) => {
  simplify(pipeline.graph);
};
