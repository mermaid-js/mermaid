// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/result.go), Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/result.go, seedgraph.go and layout.go (d2 411e9ce52):
// `seedResult`, `seedInput`, `runSeed`, `evaluateSeedResult`, `considerSeedCandidate` and
// `refineSeedResult`. Go's `seedInput.bindings` are D2's records and are not ported: the
// Mermaid adapter keeps its own (`TalaInput`).
// cspell:ignore seedgraph

import { layout } from '../engine/layout.ts';
import type { LayoutOptions } from '../engine/layout.ts';
import type { PipelineStage } from '../engine/pipeline.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import type { EntityId } from '../layoutgraph/id.ts';
import { newRunContext } from '../layoutgraph/run-context.ts';
import type { OrientationTrial } from '../layoutgraph/run-context.ts';
import { MAX_TRANSACTION_WORK_UNITS } from '../limits/work.ts';
import type { RenderWorkBudget } from '../limits/work.ts';
import { compareScores, finite } from '../quality/score.ts';
import type { Score } from '../quality/score.ts';
import { evaluateWithArea } from '../quality/scoring.ts';
import { ResultValidationError } from './result-validate-errors.ts';
import {
  validateCompletedGraph,
  validateLayoutResultMetadata,
  validateLayoutResultTopology,
} from './result-validate.ts';
import { isAttemptFailure } from './seeds.ts';

/**
 * Go's `seedInput`: the layout's input, which no attempt changes, with what every attempt of
 * it runs with. `workLimit` and `stages` are a test's or the bench's; a render has neither.
 */
export interface SeedInput {
  readonly graph: Graph;
  /** The work budget of each attempt: the limit of its transaction work guard. */
  readonly workLimit?: number;
  /** The render-wide work budget shared across every seed, trial and guard (D851). */
  readonly renderBudget?: RenderWorkBudget;
  /** The pipeline's stages, in place of TALA's own. */
  readonly stages?: readonly PipelineStage[];
}

/** Go's `seedResult`: an attempt that was validated and scored. */
export interface SeedResult {
  readonly horizontalSource: boolean;
  readonly directionEligible: boolean;
  readonly compactHierarchySpacing: boolean;
  readonly seed: number;
  readonly graph: Graph;
  /** The sequence-defining edges of the input, which a result may lack. */
  readonly sequenceEdges: ReadonlySet<EntityId>;
  readonly score: Score;
}

/**
 * Go's `engine.Layout` as the root package calls it: one attempt on a clone of the input, with
 * a transaction budget of its own and, where Go wraps the context, an orientation trial.
 */
export function layoutAttempt(
  input: SeedInput,
  options: LayoutOptions,
  trial?: OrientationTrial
): Graph {
  const ctx = {
    ...newRunContext(
      'AutolayoutTransactions',
      input.workLimit ?? MAX_TRANSACTION_WORK_UNITS,
      input.renderBudget
    ),
    orientationTrial: trial,
  };
  return layout(ctx, input.graph, { ...options, stages: input.stages });
}

/**
 * Go's `evaluateSeedResult`: checks a completed attempt against its input and scores it. The
 * seed and the trial flags are the caller's to set: the result has Go's zero values, seed 0
 * included, which is what the compound candidate's result keeps.
 */
export function evaluateSeedResult(input: SeedInput, graph: Graph): SeedResult {
  validateCompletedGraph(graph);
  const sequenceEdges = validateLayoutResultTopology(input.graph, graph);
  validateLayoutResultMetadata(input.graph, graph, sequenceEdges);
  const [penalty, area] = evaluateWithArea(graph);
  if (!finite(penalty)) {
    throw new ResultValidationError('TALA seed result has a non-finite score');
  }
  return {
    horizontalSource: false,
    directionEligible: false,
    compactHierarchySpacing: false,
    seed: 0,
    graph,
    sequenceEdges,
    score: { penalty, area },
  };
}

/**
 * Go's `refineSeedResult`: what `build` proposes, or the incumbent when the proposal fails. An
 * optional strategy may reject a geometry or use up its own budget; that never spoils a
 * complete ordinary result. A routing refinement keeps the selected placement, and the
 * completed-layout score does not measure what it keeps, so its result is taken as it is.
 */
export function refineSeedResult(incumbent: SeedResult, build: () => SeedResult): SeedResult {
  try {
    return build();
  } catch (error) {
    if (!isAttemptFailure(error)) throw error;
    return incumbent;
  }
}

/** Go's `considerSeedCandidate`: the proposal of `build` when it scores better, else the incumbent. */
export function considerSeedCandidate(incumbent: SeedResult, build: () => SeedResult): SeedResult {
  const candidate = refineSeedResult(incumbent, build);
  return compareScores(candidate.score, incumbent.score) < 0 ? candidate : incumbent;
}
