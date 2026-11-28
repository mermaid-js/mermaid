// The `FixClusterEdgeBranching` stage: Go's `(*pipeline).fixClusterEdgeBranching` in d2
// d2layouts/d2talalayout/internal/engine/pipeline.go (d2 411e9ce52). It runs
// routing.FixClusterEdgeBranching(ctx, p.graph) (`routing/postprocess-cluster-branching.ts`,
// #1477).

import { routingFixClusterEdgeBranching as fix } from '../../routing/postprocess-cluster-branching.ts';
import type { StageRun } from '../pipeline.ts';

export const fixClusterEdgeBranching: StageRun | undefined = (pipeline) => {
  fix(pipeline.graph);
};
