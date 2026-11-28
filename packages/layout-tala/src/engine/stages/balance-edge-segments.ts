// The `BalanceEdgeSegments` stage: Go's `(*pipeline).balanceEdgeSegments` in d2
// d2layouts/d2talalayout/internal/engine/pipeline.go (d2 411e9ce52). It runs
// routing.BalanceEdgeSegments(ctx, p.graph) (`routing/postprocess.ts`, #1477).

import { routingBalanceEdgeSegments as balance } from '../../routing/postprocess.ts';
import type { StageRun } from '../pipeline.ts';

export const balanceEdgeSegments: StageRun | undefined = (pipeline) => {
  balance(pipeline.graph);
};
