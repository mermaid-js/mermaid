// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/engine/pipeline.go),
// Copyright 2022 Terrastruct Inc.

// The `NodePlacement` stage: Go's `(*pipeline).nodePlacementStage` in d2
// d2layouts/d2talalayout/internal/engine/pipeline.go (d2 411e9ce52). It runs placement.Place(ctx,
// p.graph, p.seed), ported in `placement/stages.ts` and `placement/node-placement.ts` (#1471).

import { placementPlace } from '../../placement/stages.ts';
import type { StageRun } from '../pipeline.ts';

export const nodePlacement: StageRun = (pipeline, ctx) => {
  placementPlace(ctx, pipeline.graph, pipeline.seed);
};
