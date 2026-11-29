// The `NudgeEdgeChannels` stage: Go's `(*pipeline).nudgeEdgeChannels` in d2
// d2layouts/d2talalayout/internal/engine/pipeline.go (d2 411e9ce52). It runs
// routing.NudgeEdgeChannels(ctx, p.graph) (`routing/nudge-channels-stage.ts`, #1477).

import { routingNudgeEdgeChannels as nudge } from '../../routing/nudge-channels-stage.ts';
import type { StageRun } from '../pipeline.ts';

export const nudgeEdgeChannels: StageRun | undefined = (pipeline) => {
  nudge(pipeline.graph);
};
