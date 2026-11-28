// The `PlaceLabels` stage: Go's `(*pipeline).placeLabels` in d2
// d2layouts/d2talalayout/internal/engine/pipeline.go (d2 411e9ce52). It runs labeling.Place(ctx,
// p.graph), ported in `labeling/placement.ts` (#1478).

import { place } from '../../labeling/placement.ts';
import type { StageRun } from '../pipeline.ts';

export const placeLabels: StageRun | undefined = (pipeline) => {
  place(pipeline.graph);
};
