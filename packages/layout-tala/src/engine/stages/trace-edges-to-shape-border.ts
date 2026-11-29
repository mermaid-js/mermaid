// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/engine/pipeline.go),
// Copyright 2022 Terrastruct Inc.

// The `TraceEdgesToShapeBorder` stage: Go's `(*pipeline).traceEdgesToShapeBorder` in d2
// d2layouts/d2talalayout/internal/engine/pipeline.go (d2 411e9ce52). It runs
// routing.TraceEdgesToShapeBorder(ctx, p.graph) (`routing/trace-stage.ts`, #1477): each route's
// ends moved from the node's box to its drawn shape (d2's `shape.TraceToShapeBorder`,
// `shape/trace.ts`).

import { routingTraceEdgesToShapeBorder as traceEdges } from '../../routing/trace-stage.ts';
import type { StageRun } from '../pipeline.ts';

export const traceEdgesToShapeBorder: StageRun = (pipeline) => {
  traceEdges(pipeline.graph);
};
