// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/engine/pipeline.go),
// Copyright 2022 Terrastruct Inc.

// The `ReorderDuplicates` stage: Go's `(*pipeline).reorderDuplicates` in d2
// d2layouts/d2talalayout/internal/engine/pipeline.go (d2 411e9ce52). It runs
// routing.ReorderDuplicates(ctx, p.graph) (`routing/coordinator-reorder-duplicates.ts`, #1477):
// a labeled straight edge inside a bundle of duplicates trades routes with an outer one.

import { routingReorderDuplicates as routeReorderDuplicates } from '../../routing/coordinator-reorder-duplicates.ts';
import type { StageRun } from '../pipeline.ts';

export const reorderDuplicates: StageRun = (pipeline) => {
  routeReorderDuplicates(pipeline.graph);
};
