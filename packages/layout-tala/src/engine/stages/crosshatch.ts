// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/engine/pipeline.go),
// Copyright 2022 Terrastruct Inc.

// The `Crosshatch` stage: Go's `(*pipeline).crosshatchStage` in d2
// d2layouts/d2talalayout/internal/engine/pipeline.go (d2 411e9ce52). It runs
// routing.Crosshatch(ctx, p.graph) (`routing/coordinator-crosshatch.ts`, #1477): a cluster's
// external edges that share a member's port become straight lines between node borders.

import { routingCrosshatch as routeCrosshatch } from '../../routing/coordinator-crosshatch.ts';
import type { StageRun } from '../pipeline.ts';

export const crosshatch: StageRun = (pipeline) => {
  routeCrosshatch(pipeline.graph);
};
