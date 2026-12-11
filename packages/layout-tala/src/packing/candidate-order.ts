// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/packing/candidate_order.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/packing/candidate_order.go (d2 411e9ce52):
// `packTrial`, `candidateOrdering` and `prepare`.
//
// Go's package variable `candidateOrderingDisabled`, which only tests set, is the `disabled`
// field of the ordering here (no module state).
//
// Bin packing keeps the valid candidate with the lowest score, the first in candidate order
// among equal scores. A candidate is valid when its transaction commits and the checks after
// the commit pass; committing every candidate is the expensive part. `prepare` drops the
// candidates whose commit is certain to be rejected (`placementRejected`) and scores the rest
// on the translated geometry without a transaction. The caller validates them by ascending
// score, stable in candidate order, and stops at the first valid one. A candidate whose score
// is NaN or infinite can never be chosen and is dropped. Only the work charged changes.

import type { Point } from '../geo/point.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import type { Node } from '../layoutgraph/node.ts';
import { translate } from '../layoutgraph/node-overlap.ts';
import { placementRejected } from '../layoutgraph/transaction-prefilter.ts';
import type { Transaction } from '../layoutgraph/transaction.ts';
import type { WorkGuard } from '../limits/work.ts';
import { sortStableFunc } from '../xsort/index.ts';
import { compareScores, frameScore, usableScore } from './score.ts';
import type { PackingFrame, PackingScore } from './score.ts';

/** Go's `packTrial`: a candidate (its index in the list) and the packing's score there. */
export interface PackTrial {
  index: number;
  score: PackingScore;
}

/** Go's `candidateOrdering`: the candidates kept, and their order by ascending score. */
export interface CandidateOrdering {
  trials: PackTrial[];
  order: number[];
  /** Go's `candidateOrderingDisabled`: `prepare` declines, as tests set it. */
  disabled: boolean;
}

/** A new, empty ordering. */
export function newCandidateOrdering(disabled = false): CandidateOrdering {
  return { trials: [], order: [], disabled };
}

/** What `prepare` scores: the subgraph that moves and the frame it is scored in. */
export interface CandidateTrial {
  txn: Transaction;
  g: Graph;
  candidates: readonly Point[];
  currPacking: readonly Node[];
  currTL: Point;
  packedWithCurr: readonly Node[];
  frame: PackingFrame;
}

/** The score at `p`, or `undefined` for a candidate that cannot be chosen. */
function scoreCandidate(
  trial: CandidateTrial,
  p: Point,
  guard: WorkGuard
): PackingScore | undefined {
  const { currPacking, currTL } = trial;
  const offsetX = p.x - currTL.x;
  const offsetY = p.y - currTL.y;
  const topLefts = currPacking.map((n) => {
    const topLeft = n.topLeft as Point;
    return { x: topLeft.x + offsetX, y: topLeft.y + offsetY };
  });
  if (placementRejected(trial.txn, currPacking, topLefts)) return undefined;
  // Every position is saved before any move: nodes sharing a top-left point are translated
  // once each, as the commit's operation translates them.
  const saved = currPacking.map((n) => ({ ...(n.topLeft as Point) }));
  for (const n of currPacking) translate(n, offsetX, offsetY);
  try {
    const score = frameScore(trial.frame, trial.packedWithCurr, guard);
    return usableScore(score) ? score : undefined;
  } finally {
    currPacking.forEach((n, k) => {
      Object.assign(n.topLeft as Point, saved[k]);
    });
  }
}

/**
 * Go's `(*candidateOrdering).prepare`: fills the trials and their order for the candidates of
 * `currPacking`, and returns whether the ordering applies. It does not with clusters or
 * sequences: a commit then also syncs them, which can move other nodes, so the score after
 * the commit need not be the score of the translated geometry.
 */
export function prepareCandidateOrdering(
  o: CandidateOrdering,
  trial: CandidateTrial,
  guard: WorkGuard
): boolean {
  o.trials = [];
  o.order = [];
  if (o.disabled || trial.g.clusters.size !== 0 || trial.g.sequences.size !== 0) return false;
  // The translation fails inside the commit, as it did.
  if (trial.currPacking.some((n) => n.topLeft === undefined)) return false;
  trial.candidates.forEach((p, index) => {
    guard.step();
    const score = scoreCandidate(trial, p, guard);
    if (score !== undefined) o.trials.push({ index, score });
  });
  o.order = o.trials.map((_, k) => k);
  sortStableFunc(o.order, (a, b) =>
    compareScores((o.trials[a] as PackTrial).score, (o.trials[b] as PackTrial).score)
  );
  return true;
}
