// The `PreprocessSequences` stage: Go's `(*pipeline).preprocessSequenceStage` in d2
// d2layouts/d2talalayout/internal/engine/pipeline.go (d2 411e9ce52). It runs
// grouping.AddSequences(ctx, p.graph, p.random).
// Ported by #1467 (`addSequences`, grouping/sequences.ts).

import { addSequences } from '../../grouping/sequences.ts';
import type { StageRun } from '../pipeline.ts';

export const preprocessSequences: StageRun | undefined = (pipeline) => {
  addSequences(pipeline.graph, pipeline.random);
};
