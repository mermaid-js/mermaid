// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/engine/pipeline.go),
// Copyright 2022 Terrastruct Inc.

// The `GapNormalization` stage: Go's `(*pipeline).gapNormalizationStage` in d2
// d2layouts/d2talalayout/internal/engine/pipeline.go (d2 411e9ce52). It runs
// placement.NormalizeGaps(ctx, p.graph), ported in `placement/stages.ts` and
// `placement/gapreduction.ts` (#1471), and keeps whether it changed anything in
// `alignAxesNeeded`.
// cspell:ignore gapreduction

import { normalizeGaps } from '../../placement/stages.ts';
import type { StageRun } from '../pipeline.ts';

export const gapNormalization: StageRun = (pipeline, ctx) => {
  pipeline.alignAxesNeeded = normalizeGaps(ctx, pipeline.graph);
};
