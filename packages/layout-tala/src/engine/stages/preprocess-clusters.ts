// The `PreprocessClusters` stage: Go's `(*pipeline).preprocessClusters` in d2
// d2layouts/d2talalayout/internal/engine/pipeline.go (d2 411e9ce52). It runs
// grouping.AddClusters(ctx, p.graph, p.seed, p.random).
// Ported by #1467 (`addClusters`, grouping/add-clusters.ts).

import { addClusters } from '../../grouping/add-clusters.ts';
import type { StageRun } from '../pipeline.ts';

export const preprocessClusters: StageRun | undefined = (pipeline, ctx) => {
  addClusters(ctx, pipeline.graph, pipeline.seed, pipeline.random);
};
