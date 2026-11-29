// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/engine/pipeline.go),
// Copyright 2022 Terrastruct Inc.

// The `Preprocess` stage: Go's `(*pipeline).preprocessStage` in d2
// d2layouts/d2talalayout/internal/engine/pipeline.go (d2 411e9ce52). It runs
// placement.Prepare(p.graph), ported in `placement/stages.ts` (#1471): `loops.ComputeOffsets`
// (`loops/loops.ts`, #1471; #1476 adds the rest of loops there), `labeling.Initialize`
// (`labeling/model.ts`, #1478) and `Graph.ComputeNodeSpacing` (`layoutgraph/node-spacing.ts`).

import { placementPrepare } from '../../placement/stages.ts';
import type { StageRun } from '../pipeline.ts';

export const preprocess: StageRun = (pipeline) => {
  placementPrepare(pipeline.graph);
};
