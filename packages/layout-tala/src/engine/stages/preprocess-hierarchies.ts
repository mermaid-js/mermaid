// The `PreprocessHierarchies` stage: Go's `(*pipeline).preprocessHierarchies` in d2
// d2layouts/d2talalayout/internal/engine/pipeline.go (d2 411e9ce52). It runs
// p.hierarchyDiscovery.Assign (`assignHierarchies`, hierarchy/discovery.ts) on
// hierarchy.Candidates (`candidates`, hierarchy/eligibility.ts), p.hierarchyPlacement.Place
// (`placeHierarchies`, hierarchy/placement.ts) and hierarchy.RemoveIsolatedMemberships, ported
// by #1468.

import { assignHierarchies, removeIsolatedMemberships } from '../../hierarchy/discovery.ts';
import { candidates } from '../../hierarchy/eligibility.ts';
import { placeHierarchies } from '../../hierarchy/placement.ts';
import type { StageRun } from '../pipeline.ts';

export const preprocessHierarchies: StageRun | undefined = (pipeline, ctx) => {
  const g = pipeline.graph;
  assignHierarchies(pipeline.hierarchyDiscovery, ctx, g, undefined, candidates(g));
  placeHierarchies(pipeline.hierarchyPlacement, ctx, g, undefined);
  removeIsolatedMemberships(g);
};
