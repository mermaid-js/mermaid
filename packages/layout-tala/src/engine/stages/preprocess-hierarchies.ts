// The `PreprocessHierarchies` stage: Go's `(*pipeline).preprocessHierarchies` in d2
// d2layouts/d2talalayout/internal/engine/pipeline.go (d2 411e9ce52). It runs
// p.hierarchyDiscovery.Assign, p.hierarchyPlacement.Place and hierarchy.RemoveIsolatedMemberships.
//
// Not ported yet (#1468): `undefined` makes the stage pass through. The ticket that ports it
// replaces `undefined` with the stage's function. It also moves `HierarchyPlacement` and
// `HierarchyDiscovery` out of `engine/pipeline.ts` into `hierarchy/`, the one change another
// file of `engine/` gets from a stage ticket.

import type { StageRun } from '../pipeline.ts';

export const preprocessHierarchies: StageRun | undefined = undefined;
