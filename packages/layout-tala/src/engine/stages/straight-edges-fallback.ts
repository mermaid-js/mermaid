// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/engine/pipeline.go),
// Copyright 2022 Terrastruct Inc.

// The `StraightEdgesFallback` stage: Go's `(*pipeline).straightEdgesFallback` in d2
// d2layouts/d2talalayout/internal/engine/pipeline.go (d2 411e9ce52). It runs
// routing.StraightEdgesFallback(ctx, p.graph) (`routing/coordinator-straight-fallback.ts`,
// #1477): an edge whose best straight line costs less than its route takes the line.

import { routingStraightEdgesFallback as routeStraightEdgesFallback } from '../../routing/coordinator-straight-fallback.ts';
import type { StageRun } from '../pipeline.ts';

export const straightEdgesFallback: StageRun = (pipeline) => {
  routeStraightEdgesFallback(pipeline.graph);
};
