// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/engine/pipeline.go),
// Copyright 2022 Terrastruct Inc.

// The `BalanceEdgeSegments` stage: Go's `(*pipeline).balanceEdgeSegments` in d2
// d2layouts/d2talalayout/internal/engine/pipeline.go (d2 411e9ce52). It runs
// routing.BalanceEdgeSegments(ctx, p.graph) (`routing/postprocess.ts`, #1477).

import { routingBalanceEdgeSegments as balance } from '../../routing/postprocess.ts';
import type { StageRun } from '../pipeline.ts';

export const balanceEdgeSegments: StageRun = (pipeline) => {
  balance(pipeline.graph);
};
