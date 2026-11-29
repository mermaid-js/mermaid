// The `SwapEdgePorts` stage: Go's `(*pipeline).swapEdgePorts` in d2
// d2layouts/d2talalayout/internal/engine/pipeline.go (d2 411e9ce52). It runs
// routing.SwapAllEdgePorts(ctx, p.graph) (`routing/swap-ports.ts`, #1477).

import { swapAllEdgePorts } from '../../routing/swap-ports.ts';
import type { StageRun } from '../pipeline.ts';

export const swapEdgePorts: StageRun | undefined = (pipeline) => {
  swapAllEdgePorts(pipeline.graph);
};
