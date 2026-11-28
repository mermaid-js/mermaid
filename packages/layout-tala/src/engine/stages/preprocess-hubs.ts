// The `PreprocessHubs` stage: Go's `(*pipeline).preprocessHubs` in d2
// d2layouts/d2talalayout/internal/engine/pipeline.go (d2 411e9ce52). It runs proximity.AddHubs(ctx,
// p.graph).
// Ported by #1467 (`addHubs`, proximity/hubs.ts).

import { addHubs } from '../../proximity/hubs.ts';
import type { StageRun } from '../pipeline.ts';

export const preprocessHubs: StageRun | undefined = (pipeline) => {
  addHubs(pipeline.graph);
};
