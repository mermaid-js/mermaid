// Ported from d2 d2layouts/d2talalayout/internal/quality/evaluation_guard.go (d2 411e9ce52):
// the evaluation budget, `chargeEvaluationWork` and `evaluationIsDescendantOf`, which
// inspection uses. `newEvaluationWorkGuard`, `chargeEvaluationAreaWork` and the calibrated
// corpus range are the scoring's and come with #1479, in this file. Go's guard polls a context;
// the port has none.

import { MAX_ENGINE_TREE_DEPTH } from '../limits/work.ts';
import type { WorkGuard } from '../limits/work.ts';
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
