// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/engine/pipeline.go),
// Copyright 2022 Terrastruct Inc.

// The `BinPack` stage: Go's `(*pipeline).binPack` in d2
// d2layouts/d2talalayout/internal/engine/pipeline.go (d2 411e9ce52). It runs
// packing.Pack(ctx, p.graph, nil), ported in `packing/binpack.ts` (#1473). The stage runs twice:
// before routing, when it estimates the routes, and after, when it keeps them clear.

import { pack } from '../../packing/binpack.ts';
import type { StageRun } from '../pipeline.ts';

export const binPack: StageRun = (pipeline, ctx) => {
  pack(ctx, pipeline.graph, undefined);
};
