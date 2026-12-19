// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/engine/pipeline.go),
// Copyright 2022 Terrastruct Inc.

// The `PreprocessClusters` stage: Go's `(*pipeline).preprocessClusters` in d2
// d2layouts/d2talalayout/internal/engine/pipeline.go (d2 411e9ce52). It runs
// grouping.AddClusters(ctx, p.graph, p.seed, p.random).
// Ported by #1467 (`addClusters`, grouping/add-clusters.ts).

import { addClusters } from '../../grouping/add-clusters.ts';
import type { StageRun } from '../pipeline.ts';

export const preprocessClusters: StageRun = (pipeline, ctx) => {
  addClusters(ctx, pipeline.graph, pipeline.seed, pipeline.random);
};
