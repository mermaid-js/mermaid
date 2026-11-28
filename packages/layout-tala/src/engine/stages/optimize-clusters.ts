// The `OptimizeClusters` stage: Go's `(*pipeline).optimizeClustersStage` in d2
// d2layouts/d2talalayout/internal/engine/pipeline.go (d2 411e9ce52). It runs
// p.graph.ComputeCellSize() and placement.OptimizeClusters(ctx, p.graph), whose result sets
// p.alignAxesNeeded. Ported in
// `placement/cluster-optimization.ts` (#1472).

import { computeCellSize } from '../../layoutgraph/graph-cell-size.ts';
import { placementOptimizeClusters } from '../../placement/cluster-optimization.ts';
import type { StageRun } from '../pipeline.ts';

export const optimizeClusters: StageRun | undefined = (pipeline, ctx) => {
  computeCellSize(pipeline.graph);
  pipeline.alignAxesNeeded = placementOptimizeClusters(ctx, pipeline.graph);
};
