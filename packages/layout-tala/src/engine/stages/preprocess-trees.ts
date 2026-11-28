// The `PreprocessTrees` stage: Go's `(*pipeline).preprocessTreesStage` in d2
// d2layouts/d2talalayout/internal/engine/pipeline.go (d2 411e9ce52). It runs trees.Preprocess(ctx,
// p.graph).
//
// Not ported yet (#1469): `undefined` makes the stage pass through. The ticket that ports it
// replaces `undefined` with the stage's function and changes nothing else in `engine/`.

import type { StageRun } from '../pipeline.ts';

export const preprocessTrees: StageRun | undefined = undefined;
