// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/engine/pipeline.go),
// Copyright 2022 Terrastruct Inc.

// The `SimplifyEdgeRoutes` stage: Go's `(*pipeline).simplifyEdgeRoutes` in d2
// d2layouts/d2talalayout/internal/engine/pipeline.go (d2 411e9ce52). It runs
// routing.SimplifyEdgeRoutes (`routing/edge-simplify.ts`, #1477). No case of TALA's testdata
// changes the graph at this stage; its ported Go unit tests are the proof.

import { routingSimplifyEdgeRoutes as simplify } from '../../routing/edge-simplify.ts';
import type { StageRun } from '../pipeline.ts';

export const simplifyEdgeRoutes: StageRun = (pipeline) => {
  simplify(pipeline.graph);
};
