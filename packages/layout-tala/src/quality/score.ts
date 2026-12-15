// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/quality/score.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/quality/score.go (d2 411e9ce52): `Score`,
// `Evaluate`, `Compare` and `finite`.

import type { Graph } from '../layoutgraph/graph.ts';
import { evaluateWithArea } from './scoring.ts';

/**
 * Go's `Score`: the original TALA penalty and the separate area tie-breaker. The diagnostic
 * geometry of `inspect` is deliberately not part of this order.
 */
export interface Score {
  readonly penalty: number;
  readonly area: number;
}

/** Go's `Evaluate`: `evaluateWithArea` as a `Score`. */
export function evaluate(graph: Graph | undefined): Score {
  const [penalty, area] = evaluateWithArea(graph);
  return { penalty, area };
}

/** Go's `cmp.Compare` on floats: a NaN sorts before every number. */
function cmpCompare(left: number, right: number): number {
  const leftNaN = Number.isNaN(left);
  const rightNaN = Number.isNaN(right);
  if (leftNaN) return rightNaN ? 0 : -1;
  if (rightNaN || left > right) return 1;
  return left < right ? -1 : 0;
}

/** Go's `compareNumber`: a value that is not finite (or negative, for an area) loses. */
function compareNumber(left: number, right: number, nonnegative: boolean): number {
  const leftValid = finite(left) && (!nonnegative || left >= 0);
  const rightValid = finite(right) && (!nonnegative || right >= 0);
  if (leftValid && !rightValid) return -1;
  if (!leftValid && rightValid) return 1;
  if (!leftValid) return 0;
  return cmpCompare(left, right);
}

/**
 * Go's `(Score).Compare`: penalties exactly, then areas; negative when `score` is better. It
 * is the order of the seed results (`layoutScore.compare` of result.go) too.
 */
export function compareScores(score: Score, other: Score): number {
  const comparison = compareNumber(score.penalty, other.penalty, false);
  if (comparison !== 0) return comparison;
  return compareNumber(score.area, other.area, true);
}

/** Go's `finite`: neither NaN nor an infinity. */
export function finite(value: number): boolean {
  return !Number.isNaN(value) && value !== Infinity && value !== -Infinity;
}
