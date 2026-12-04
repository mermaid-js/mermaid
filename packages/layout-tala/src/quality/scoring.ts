// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/quality/scoring.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/quality/scoring.go (d2 411e9ce52):
// `EvaluateWithArea`, the score of a completed layout that seed selection orders results by.
// It reads the positioned graph and changes nothing; a lower score is better. Go returns the
// guard's units beside the score, also when it fails; the port puts them on the error
// (`unitsOfFailure`).

import type { Point } from '../geo/point.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { graphArea } from '../layoutgraph/graph-placement.ts';
import { validatePositionedGraph } from '../layoutgraph/positioned-validation.ts';
import type { WorkGuard } from '../limits/work.ts';
import { countNonSharedCrossings } from './crossings.ts';
import { QualityError } from './errors.ts';
import {
  chargeEvaluationAreaWork,
  MAX_EVALUATION_WORK_UNITS,
  newEvaluationWorkGuard,
} from './evaluation-guard.ts';
import { scoreExistingLabelPlacements } from './label-scoring.ts';
import { withUnits } from './units.ts';

/**
 * Go's `EvaluateWithArea`: the layout's penalty and the graph's area, apart. The area is a
 * strict tie-breaker: folded into the penalty it made 100 smaller than 99 (0.1 against 0.99).
 */
export function evaluateWithArea(graph: Graph | undefined): [penalty: number, area: number] {
  const [penalty, area] = evaluateWithAreaLimit(graph, MAX_EVALUATION_WORK_UNITS);
  return [penalty, area];
}

/** Half a point for each turn of a route and three for each diagonal segment. */
function scoreRoutes(graph: Graph, guard: WorkGuard): number {
  let score = 0;
  for (const edge of graph.edges) {
    guard.step();
    if (edge.from.cluster !== undefined || edge.to.cluster !== undefined) continue;
    score += Math.max(0, edge.points.length - 2) * 0.5;
    for (let i = 0; i < edge.points.length - 1; i++) {
      guard.step();
      const current = edge.points[i] as Point;
      const next = edge.points[i + 1] as Point;
      if (current.x !== next.x && current.y !== next.y) score += 3;
    }
  }
  return score;
}

/** Go's `evaluateWithAreaLimit`: the penalty, the area and the units charged. */
export function evaluateWithAreaLimit(
  graph: Graph | undefined,
  workLimit: number
): [penalty: number, area: number, used: number] {
  if (graph === undefined) throw new QualityError('cannot evaluate a nil graph');
  // The preflight is at the quality boundary, so a candidate's evaluation and a direct caller
  // get the same bounds.
  validatePositionedGraph('Evaluate', graph);
  const guard = newEvaluationWorkGuard(workLimit, graph.renderBudget);
  return withUnits(guard, () => {
    let score = scoreRoutes(graph, guard);
    score += countNonSharedCrossings(graph.edges, guard);
    score += 1 - scoreExistingLabelPlacements(graph, guard);
    chargeEvaluationAreaWork(graph, guard);
    return [score, graphArea(graph), guard.used];
  });
}
