// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/hierarchy/rank.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/hierarchy/rank.go (d2 411e9ce52): `rankEdge`,
// `rankMinSpan`, `rankProblem` and the checked int64 arithmetic (`checkedSubInt64`,
// `checkedAddInt64`, `checkedMulInt64`); `rankSlack` and `rankSpan` of rank_simplex.go.
//
// Go's levels, weights and cut values are int64. Here they are numbers: TALA's limits keep them
// far below 2^53 (at most 10,000 levels, weights at most 50,000 per edge and 50,000 edges), so
// every value Go computes is exact. The checked operations report an overflow where the result
// is not a safe integer, where Go's report one past int64; no TALA graph reaches either bound.
// Go returns `false` for an overflow and its caller returns "<what> overflow"; here the checked
// operation throws that error itself.

import { InvariantError } from '../invariant/errors.ts';
import type { EntityId } from '../layoutgraph/id.ts';
import type { Node } from '../layoutgraph/node.ts';

/** Go's `rankEdge`: an edge of the problem, by node index. */
export interface RankEdge {
  from: number;
  to: number;
  weight: number;
  id: EntityId;
}

/** Go's `rankMinSpan`: every edge spans at least one level. */
export const RANK_MIN_SPAN = 1;

/** Go's `rankProblem`. */
export interface RankProblem {
  nodes: Node[];
  edges: RankEdge[];
  /** The edges are sorted by source; node `i`'s are `outgoingStart[i]` to `outgoingStart[i+1]`. */
  outgoingStart: number[];
  /** Edge indexes by edge id: the order of Bland's rule. */
  pivotOrder: number[];
}

function overflow(what: string): Error {
  return new Error(`${what} overflow`);
}

/** Go's `checkedSubInt64`, throwing Go's "<what> overflow" where Go returns false. */
export function checkedSub(a: number, b: number, what: string): number {
  const result = a - b;
  if (!Number.isSafeInteger(result)) throw overflow(what);
  return result;
}

/** Go's `checkedAddInt64`. */
export function checkedAdd(a: number, b: number, what: string): number {
  const result = a + b;
  if (!Number.isSafeInteger(result)) throw overflow(what);
  return result;
}

/** Go's `checkedMulInt64`. */
export function checkedMul(a: number, b: number, what: string): number {
  if (a === 0 || b === 0) return 0;
  const result = a * b;
  if (!Number.isSafeInteger(result)) throw overflow(what);
  return result;
}

/** Go's `rankSlack`: the span beyond the minimum; a negative slack breaks an invariant. */
export function rankSlack(edge: RankEdge, levels: readonly number[]): number {
  const span = rankSpan(edge, levels);
  const slack = checkedSub(span, RANK_MIN_SPAN, 'edge slack');
  if (slack < 0) throw new InvariantError(`infeasible span ${span}`);
  return slack;
}

/** Go's `rankSpan`. */
export function rankSpan(edge: RankEdge, levels: readonly number[]): number {
  return checkedSub(levels[edge.to] as number, levels[edge.from] as number, 'edge span');
}
