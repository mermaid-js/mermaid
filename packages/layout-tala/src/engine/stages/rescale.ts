// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/engine/pipeline.go),
// Copyright 2022 Terrastruct Inc.

// The `Rescale` stage: Go's `(*pipeline).rescaleStage` in d2
// d2layouts/d2talalayout/internal/engine/pipeline.go (d2 411e9ce52). It runs
// p.graph.ComputeCellSize() (`layoutgraph/graph-cell-size.ts`, #1470) and placement.Pad(p.graph)
// (`placement/stages.ts`, #1471).

import { computeCellSize } from '../../layoutgraph/graph-cell-size.ts';
import { placementPad } from '../../placement/stages.ts';
import type { StageRun } from '../pipeline.ts';

export const rescale: StageRun = (pipeline) => {
  computeCellSize(pipeline.graph);
  placementPad(pipeline.graph);
};
