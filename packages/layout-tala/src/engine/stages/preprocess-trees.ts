// The `PreprocessTrees` stage: Go's `(*pipeline).preprocessTreesStage` in d2
// d2layouts/d2talalayout/internal/engine/pipeline.go (d2 411e9ce52). It runs trees.Preprocess(ctx,
// p.graph), ported by #1469 (`treesPreprocess`, trees/layout.ts).

import { treesPreprocess } from '../../trees/layout.ts';
import type { StageRun } from '../pipeline.ts';

export const preprocessTrees: StageRun | undefined = (pipeline) => {
  treesPreprocess(pipeline.graph);
};
