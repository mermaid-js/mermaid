// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/engine/pipeline.go),
// Copyright 2022 Terrastruct Inc.

// The `PreprocessTrees` stage: Go's `(*pipeline).preprocessTreesStage` in d2
// d2layouts/d2talalayout/internal/engine/pipeline.go (d2 411e9ce52). It runs trees.Preprocess(ctx,
// p.graph), ported by #1469 (`treesPreprocess`, trees/layout.ts).

import { treesPreprocess } from '../../trees/layout.ts';
import type { StageRun } from '../pipeline.ts';

export const preprocessTrees: StageRun = (pipeline) => {
  treesPreprocess(pipeline.graph);
};
