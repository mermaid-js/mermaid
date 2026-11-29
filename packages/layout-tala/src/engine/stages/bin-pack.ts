// The `BinPack` stage: Go's `(*pipeline).binPack` in d2
// d2layouts/d2talalayout/internal/engine/pipeline.go (d2 411e9ce52). It runs
// packing.Pack(ctx, p.graph, nil), ported in `packing/binpack.ts` (#1473). The stage runs twice:
// before routing, when it estimates the routes, and after, when it keeps them clear.

import { pack } from '../../packing/binpack.ts';
import type { StageRun } from '../pipeline.ts';

export const binPack: StageRun | undefined = (pipeline, ctx) => {
  pack(ctx, pipeline.graph, undefined);
};
