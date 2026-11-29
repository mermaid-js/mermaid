// The `StraightEdgesFallback` stage: Go's `(*pipeline).straightEdgesFallback` in d2
// d2layouts/d2talalayout/internal/engine/pipeline.go (d2 411e9ce52). It runs
// routing.StraightEdgesFallback(ctx, p.graph) (`routing/coordinator-straight-fallback.ts`,
// #1477): an edge whose best straight line costs less than its route takes the line.

import { routingStraightEdgesFallback as routeStraightEdgesFallback } from '../../routing/coordinator-straight-fallback.ts';
import type { StageRun } from '../pipeline.ts';

export const straightEdgesFallback: StageRun | undefined = (pipeline) => {
  routeStraightEdgesFallback(pipeline.graph);
};
