// The `BalanceSymmetry` stage: Go's `(*pipeline).balanceSymmetryStage` in d2
// d2layouts/d2talalayout/internal/engine/pipeline.go (d2 411e9ce52). It runs
// placement.BalanceSymmetry(ctx, p.graph). Ported in
// `placement/symmetry.ts` (#1472).

import { placementBalanceSymmetry } from '../../placement/symmetry.ts';
import type { StageRun } from '../pipeline.ts';

export const balanceSymmetry: StageRun | undefined = (pipeline, ctx) => {
  placementBalanceSymmetry(ctx, pipeline.graph);
};
