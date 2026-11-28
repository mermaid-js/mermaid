// The `CleanupStuff` stage: Go's `(*pipeline).cleanupGroupsStage` in d2
// d2layouts/d2talalayout/internal/engine/pipeline.go (d2 411e9ce52). It runs
// grouping.Cleanup(p.graph).
// Ported by #1467 (`cleanup`, grouping/lifecycle.ts).

import { cleanup } from '../../grouping/lifecycle.ts';
import type { StageRun } from '../pipeline.ts';

export const cleanupStuff: StageRun | undefined = (pipeline) => {
  cleanup(pipeline.graph);
};
