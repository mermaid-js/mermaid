// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/engine/pipeline.go),
// Copyright 2022 Terrastruct Inc.

// The `SwapEdgePorts` stage: Go's `(*pipeline).swapEdgePorts` in d2
// d2layouts/d2talalayout/internal/engine/pipeline.go (d2 411e9ce52). It runs
// routing.SwapAllEdgePorts(ctx, p.graph) (`routing/swap-ports.ts`, #1477).

import { swapAllEdgePorts } from '../../routing/swap-ports.ts';
import type { StageRun } from '../pipeline.ts';

export const swapEdgePorts: StageRun = (pipeline) => {
  swapAllEdgePorts(pipeline.graph);
};
