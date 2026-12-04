// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/engine/pipeline.go),
// Copyright 2022 Terrastruct Inc.

// The `OptimizeClusters` stage: Go's `(*pipeline).optimizeClustersStage` in d2
// d2layouts/d2talalayout/internal/engine/pipeline.go (d2 411e9ce52). It runs
// p.graph.ComputeCellSize() and placement.OptimizeClusters(ctx, p.graph), whose result sets
// p.alignAxesNeeded. Ported in
// `placement/cluster-optimization.ts` (#1472).

import { computeCellSize } from '../../layoutgraph/graph-cell-size.ts';
import { placementOptimizeClusters } from '../../placement/cluster-optimization.ts';
import type { StageRun } from '../pipeline.ts';

export const optimizeClusters: StageRun = (pipeline, ctx) => {
  computeCellSize(pipeline.graph);
  pipeline.alignAxesNeeded = placementOptimizeClusters(ctx, pipeline.graph);
};
