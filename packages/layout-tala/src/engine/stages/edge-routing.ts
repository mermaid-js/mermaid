// The `EdgeRouting` stage: Go's `(*pipeline).edgeRoutingStage` and `runGraphRouting` in d2
// d2layouts/d2talalayout/internal/engine/pipeline.go (d2 411e9ce52). It runs routing.RouteGraph
// (`routing/graph-stage.ts`, #1476) and sets p.edgeRoutingComplete; on a failure the flag stays
// as it was. Go's observer keeps routing snapshots for developer tooling, which the pipeline
// does not port; the conformance harness takes its own through `routeGraph`'s observer.

import { routeGraph } from '../../routing/graph-stage.ts';
import type { StageRun } from '../pipeline.ts';

export const edgeRouting: StageRun | undefined = (pipeline) => {
  pipeline.edgeRoutingComplete = routeGraph(pipeline.graph, {
    forceReroute: pipeline.forceReroute,
    routesPreviouslyCompleted: pipeline.edgeRoutingComplete,
  });
};
