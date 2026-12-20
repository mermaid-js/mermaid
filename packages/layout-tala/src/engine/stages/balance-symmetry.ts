// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/engine/pipeline.go),
// Copyright 2022 Terrastruct Inc.

// The `BalanceSymmetry` stage: Go's `(*pipeline).balanceSymmetryStage` in d2
// d2layouts/d2talalayout/internal/engine/pipeline.go (d2 411e9ce52). It runs
// placement.BalanceSymmetry(ctx, p.graph). Ported in
// `placement/symmetry.ts` (#1472).

import { placementBalanceSymmetry } from '../../placement/symmetry.ts';
import type { StageRun } from '../pipeline.ts';

export const balanceSymmetry: StageRun = (pipeline, ctx) => {
  placementBalanceSymmetry(ctx, pipeline.graph);
};
