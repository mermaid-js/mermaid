// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/engine/pipeline.go),
// Copyright 2022 Terrastruct Inc.

// The `Dejitter` stage: Go's `(*pipeline).dejitterStage` in d2
// d2layouts/d2talalayout/internal/engine/pipeline.go (d2 411e9ce52). It runs
// placement.Dejitter(ctx, p.graph), whose result sets p.forceReroute. Ported in
// `placement/dejitter.ts` (#1472).

import { placementDejitter } from '../../placement/dejitter.ts';
import type { StageRun } from '../pipeline.ts';

export const dejitter: StageRun = (pipeline, ctx) => {
  pipeline.forceReroute = placementDejitter(ctx, pipeline.graph);
};
