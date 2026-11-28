// The `GapNormalization` stage: Go's `(*pipeline).gapNormalizationStage` in d2
// d2layouts/d2talalayout/internal/engine/pipeline.go (d2 411e9ce52). It runs
// placement.NormalizeGaps(ctx, p.graph), ported in `placement/stages.ts` and
// `placement/gapreduction.ts` (#1471), and keeps whether it changed anything in
// `alignAxesNeeded`.
// cspell:ignore gapreduction

import { normalizeGaps } from '../../placement/stages.ts';
import type { StageRun } from '../pipeline.ts';

export const gapNormalization: StageRun | undefined = (pipeline, ctx) => {
  pipeline.alignAxesNeeded = normalizeGaps(ctx, pipeline.graph);
};
