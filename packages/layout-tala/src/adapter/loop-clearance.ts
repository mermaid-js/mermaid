// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/loop_clearance.go), Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/loop_clearance.go (d2 411e9ce52):
// `considerLoopClearance`. Go's context checks are cancellation, which the port does not have.

import { isLoop } from '../layoutgraph/edge.ts';
import { inspectLoopClearance } from '../quality/loop-inspection-clearance.ts';
import { evaluateSeedResult, layoutAttempt, refineSeedResult } from './seed-result.ts';
import type { SeedInput, SeedResult } from './seed-result.ts';

/**
 * Go's `considerLoopClearance`: a clean drawing keeps its seed's result. When its loops
 * collide, one trial spaces the ranks they sit on and spreads loops over their node's corners.
 */
export function considerLoopClearance(input: SeedInput, incumbent: SeedResult): SeedResult {
  if (!incumbent.graph.edges.some((edge) => !edge.isInvisible && isLoop(edge))) return incumbent;
  return refineSeedResult(incumbent, () => {
    const before = inspectLoopClearance(incumbent.graph);
    if (before.loopConflicts === 0) return incumbent;
    const graph = layoutAttempt(input, {
      seed: incumbent.seed,
      compactHierarchySpacing: incumbent.compactHierarchySpacing,
      loopClearance: true,
    });
    const after = inspectLoopClearance(graph);
    if (!after.improves(before)) return incumbent;
    return {
      ...evaluateSeedResult(input, graph),
      seed: incumbent.seed,
      compactHierarchySpacing: incumbent.compactHierarchySpacing,
    };
  });
}
