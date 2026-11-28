// The `TraceEdgesToShapeBorder` stage: Go's `(*pipeline).traceEdgesToShapeBorder` in d2
// d2layouts/d2talalayout/internal/engine/pipeline.go (d2 411e9ce52). It runs
// routing.TraceEdgesToShapeBorder(ctx, p.graph) (`routing/trace-stage.ts`, #1477): each route's
// ends moved from the node's box to its drawn shape (d2's `shape.TraceToShapeBorder`,
// `shape/trace.ts`).

import { routingTraceEdgesToShapeBorder as traceEdges } from '../../routing/trace-stage.ts';
import type { StageRun } from '../pipeline.ts';

export const traceEdgesToShapeBorder: StageRun | undefined = (pipeline) => {
  traceEdges(pipeline.graph);
};
