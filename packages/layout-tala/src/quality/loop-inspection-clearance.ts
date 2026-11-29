// Ported from d2 d2layouts/d2talalayout/internal/quality/loop_inspection.go (d2 411e9ce52):
// `InspectLoopClearance`. The record it fills, `LoopInspection`, is in loop-inspection.ts. Go's
// context poll per edge is gone: the port has no cancellation.

import type { Graph } from '../layoutgraph/graph.ts';
import { QualityError } from './errors.ts';
import { MAX_EVALUATION_WORK_UNITS } from './evaluation-guard.ts';
import { inspectWithIssues } from './inspection.ts';
import { LoopInspection } from './loop-inspection.ts';

/** Go's `InspectLoopClearance`. A visible curve makes the inspection incomplete. */
export function inspectLoopClearance(g: Graph | undefined): LoopInspection {
  if (g === undefined) throw new QualityError('cannot inspect loop clearance on a nil graph');
  for (const edge of g.edges) {
    if (!edge.isInvisible && edge.isCurve) {
      const result = new LoopInspection();
      result.incomplete = true;
      return result;
    }
  }
  const result = new LoopInspection();
  inspectWithIssues(g, MAX_EVALUATION_WORK_UNITS, result);
  return result;
}
