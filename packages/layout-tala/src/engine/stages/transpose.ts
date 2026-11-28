// The `Transpose` stage: Go's `(*pipeline).transposeStage` in d2
// d2layouts/d2talalayout/internal/engine/pipeline.go (d2 411e9ce52). It runs
// placement.TransposeAll(ctx, p.graph). Ported in
// `placement/stages.ts` and `placement/transpose.ts` (#1472).

import { transposeAll } from '../../placement/stages.ts';
import type { StageRun } from '../pipeline.ts';

export const transpose: StageRun | undefined = (pipeline, ctx) => {
  transposeAll(ctx, pipeline.graph);
};
