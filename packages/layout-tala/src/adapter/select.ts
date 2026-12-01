// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/layout.go), Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/layout.go (d2 411e9ce52): `runLocalSeed`,
// `runLocalSeeds` and the part of `Layout` between the seed plan and `applySeedResult` that
// works on TALA's own records: the seeds, then the trials of the selected result (placement
// axes, the compound candidate with its preserved routes, compact hierarchy spacing, loop
// clearance), the order of interchangeable branches (`branch-slots.ts`) and the route
// refinements (`selected-routes.ts`).
//
// Not here (D785): the whole-layout adjustments from `tightenPinnedNear` to
// `considerCenteredBranches`, which read D2's records and D2's exporter. Go gates the loop
// clearance and the route refinements on `supportsRouteRefinements`, which also reads D2's
// styles; its size rule is kept (`supportsRouteRefinements` below), its style rule is not.

import { compoundCandidate } from '../engine/compound-candidate.ts';
import { preserveCompoundRoutes } from '../engine/compound-routes.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { newRunContext } from '../layoutgraph/run-context.ts';
import type { OrientationTrial } from '../layoutgraph/run-context.ts';
import { MAX_TRANSACTION_WORK_UNITS } from '../limits/work.ts';
import { orderEquivalentBranchSlots } from './branch-slots.ts';
import { considerCompactHierarchy } from './compact-hierarchy.ts';
import { considerLoopClearance } from './loop-clearance.ts';
import { considerPlacementAxes } from './placement-axes.ts';
import { refineSelectedRoutes } from './selected-routes.ts';
import {
  considerSeedCandidate,
  evaluateSeedResult,
  layoutAttempt,
  refineSeedResult,
} from './seed-result.ts';
import type { SeedInput, SeedResult } from './seed-result.ts';
import { coordinateSeeds } from './seeds.ts';

/**
 * A step of the selection, for a test that follows it: `seed` is one seed's own result, the
 * others are the selected result after that step.
 */
export type SelectionStep =
  | 'seed'
  | 'seeds'
  | 'axes'
  | 'compound'
  | 'preserve'
  | 'compact'
  | 'loops'
  | 'branches'
  | 'routes';

/** What a test passes to `selectLayout` to see each step. */
export type SelectionObserver = (step: SelectionStep, result: SeedResult) => void;

/**
 * Go's `runLocalSeed`: one seed's attempt, validated and scored. The orientation trial of an
 * ordinary seed turns nothing; it records which alternatives the selected seed's trial may try.
 */
export function runLocalSeed(input: SeedInput, seed: number): SeedResult {
  const orientation: OrientationTrial = {
    turnSources: false,
    sourceEligible: false,
    distinctDirections: false,
    directionEligible: false,
  };
  const laidOut = layoutAttempt(input, { seed }, orientation);
  return {
    ...evaluateSeedResult(input, laidOut),
    seed,
    horizontalSource: orientation.sourceEligible,
    directionEligible: orientation.directionEligible,
  };
}

/** Go's `runLocalSeeds`: every seed, one after another, and the best result. */
export function runLocalSeeds(
  input: SeedInput,
  seeds: readonly number[],
  observe?: SelectionObserver
): SeedResult {
  return coordinateSeeds(
    seeds,
    (seed) => {
      const result = runLocalSeed(input, seed);
      observe?.('seed', result);
      return result;
    },
    (result) => result.score
  ).result;
}

/**
 * The size rule of Go's `supportsRouteRefinements` (selected_routes.go): 1 to 256 edges and at
 * most 256 nodes. Its style rule reads D2's records, which the Mermaid adapter does not have.
 */
export function supportsRouteRefinements(graph: Graph): boolean {
  return graph.edges.length !== 0 && graph.edges.length <= 256 && graph.nodes.length <= 256;
}

/** Go's compound step of `Layout`: the rigid-container proposal, when it scores better. */
function considerCompound(input: SeedInput, best: SeedResult): SeedResult {
  return considerSeedCandidate(best, () => {
    const ctx = newRunContext(
      'AutolayoutTransactions',
      input.workLimit ?? MAX_TRANSACTION_WORK_UNITS,
      input.renderBudget
    );
    const candidate = compoundCandidate(ctx, best.graph);
    if (candidate === best.graph) return best;
    return evaluateSeedResult(input, candidate);
  });
}

/** The seeds and the trials of the selected result, up to the loop clearance. */
function selectTrials(
  input: SeedInput,
  seeds: readonly number[],
  observe?: SelectionObserver
): SeedResult {
  let best = runLocalSeeds(input, seeds, observe);
  observe?.('seeds', best);
  best = considerPlacementAxes(input, best);
  observe?.('axes', best);
  const ordinary = best;
  best = considerCompound(input, best);
  observe?.('compound', best);
  if (best.graph !== ordinary.graph) {
    const selected = best;
    best = refineSeedResult(selected, () =>
      evaluateSeedResult(input, preserveCompoundRoutes(ordinary.graph, selected.graph))
    );
    observe?.('preserve', best);
    return best;
  }
  // A new compact trial cannot give a selected rigid-container arrangement and the interior
  // routes kept with it, so it runs only for an ordinary result.
  best = considerCompactHierarchy(input, best);
  observe?.('compact', best);
  if (supportsRouteRefinements(input.graph)) {
    best = considerLoopClearance(input, best);
    observe?.('loops', best);
  }
  return best;
}

/**
 * Go's `Layout`, from the seeds to the result it applies: runs every seed, selects the best
 * complete result, gives it the trials that work on TALA's records, puts a hierarchy's
 * interchangeable branches in declared order and refines its routes. `observe` sees each
 * seed's result and the selected result after each step.
 */
export function selectLayout(
  input: SeedInput,
  seeds: readonly number[],
  observe?: SelectionObserver
): SeedResult {
  const best = selectTrials(input, seeds, observe);
  orderEquivalentBranchSlots(input.graph, best.graph);
  observe?.('branches', best);
  if (supportsRouteRefinements(input.graph)) {
    refineSelectedRoutes(best.graph);
    observe?.('routes', best);
  }
  return best;
}
