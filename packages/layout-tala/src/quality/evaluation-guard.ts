// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/quality/evaluation_guard.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/quality/evaluation_guard.go (d2 411e9ce52):
// the evaluation budget, `chargeEvaluationWork`, `evaluationIsDescendantOf`,
// `newEvaluationWorkGuard`, `chargeEvaluationAreaWork` and the calibrated corpus range. Go's
// guard polls a context; the port has none.

import { isOutside } from '../label/geometry.ts';
import { UNSET } from '../label/position.ts';
import type { Edge } from '../layoutgraph/edge.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { MAX_ENGINE_TREE_DEPTH, WorkGuard } from '../limits/work.ts';
import type { RenderWorkBudget } from '../limits/work.ts';
import { ancestryParent } from '../layoutgraph/graph-walk.ts';
import type { Node } from '../layoutgraph/node.ts';
import { QualityError } from './errors.ts';

/** Go's `maxEvaluationWorkUnits`: the bound of one complete scoring or inspection pass. */
export const MAX_EVALUATION_WORK_UNITS = 50_000_000;

/** Go's `layoutgraph.MaxTopologyDepth`. */
const MAX_TOPOLOGY_DEPTH = MAX_ENGINE_TREE_DEPTH;

/** Go's `chargeEvaluationWork`. */
export function chargeEvaluationWork(guard: WorkGuard, amount: number): void {
  if (amount < 0) throw new QualityError('TALA Evaluate work charge must not be negative');
  guard.add(amount);
}

/** Go's `evaluationIsDescendantOf`: a budgeted ancestry check with a depth bound. */
export function evaluationIsDescendantOf(
  maybeDescendant: Node | undefined,
  maybeAncestor: Node | undefined,
  guard: WorkGuard
): boolean {
  let descendant = maybeDescendant;
  for (let depth = 0; ; depth++) {
    guard.step();
    if (maybeAncestor === descendant) return true;
    if (descendant === undefined) return false;
    if (depth >= MAX_TOPOLOGY_DEPTH) {
      throw new QualityError(`TALA Evaluate ancestry depth exceeds limit ${MAX_TOPOLOGY_DEPTH}`);
    }
    descendant = ancestryParent(descendant);
    if (descendant === undefined) return maybeAncestor === undefined;
  }
}

/**
 * Go's calibrated range of the work the completed-layout corpus costs to score
 * (`calibratedPublicEvaluationCorpusFloor`, `…Ceil`): below it work accounting was lost, above
 * it the limit needs a review.
 */
export const CALIBRATED_EVALUATION_CORPUS_FLOOR = 50_000;
export const CALIBRATED_EVALUATION_CORPUS_CEIL = 75_000;

/** Go's `newEvaluationWorkGuard`. */
export function newEvaluationWorkGuard(limit: number, renderBudget?: RenderWorkBudget): WorkGuard {
  if (limit < 0) throw new QualityError('TALA Evaluate work limit must not be negative');
  return new WorkGuard('Evaluate', limit, renderBudget);
}

/**
 * Go's `chargeEvaluationAreaWork`: an upper bound of what the bounding box costs, charged
 * before it runs. An outside label can make each of the four extremes scan every node, and an
 * edge's box walks its route once, and once more for each label it has.
 */
export function chargeEvaluationAreaWork(g: Graph, guard: WorkGuard): void {
  chargeEvaluationWork(guard, g.nodes.length);
  for (const node of g.nodes) {
    if (node.label === undefined || !isOutside(node.label.position)) continue;
    for (let i = 0; i < 4; i++) chargeEvaluationWork(guard, g.nodes.length);
  }
  for (const edge of g.edges) {
    const walks = routeWalks(edge);
    for (let i = 0; i < walks; i++) chargeEvaluationWork(guard, edge.points.length);
  }
}

/** How often an edge's bounding box walks its route: once, and once more for each label. */
function routeWalks(edge: Edge): number {
  const labelled =
    edge.label !== undefined && edge.points.length !== 0 && edge.label.position !== UNSET;
  return (
    1 +
    (labelled ? 1 : 0) +
    (edge.sourceArrowheadLabel === undefined ? 0 : 1) +
    (edge.targetArrowheadLabel === undefined ? 0 : 1)
  );
}
