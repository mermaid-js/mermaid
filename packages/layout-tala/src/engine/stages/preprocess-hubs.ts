// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/engine/pipeline.go),
// Copyright 2022 Terrastruct Inc.

// The `PreprocessHubs` stage: Go's `(*pipeline).preprocessHubs` in d2
// d2layouts/d2talalayout/internal/engine/pipeline.go (d2 411e9ce52). It runs proximity.AddHubs(ctx,
// p.graph).
// Ported by #1467 (`addHubs`, proximity/hubs.ts).

import { addHubs } from '../../proximity/hubs.ts';
import type { StageRun } from '../pipeline.ts';

export const preprocessHubs: StageRun = (pipeline) => {
  addHubs(pipeline.graph);
};
