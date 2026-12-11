// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/placement/optimizer_quiet.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/placement/optimizer_quiet.go (d2 411e9ce52):
// how the sized optimizer skips a swap search or a transpose whose outcome it already knows.
//
// With the score memo on, its epoch and move clock name the graph state: every change the
// optimizer or its owner makes advances the move clock (a move) or starts a new epoch. The
// routing costs are stamped as well. In an unchanged state a node's swap search finds nothing
// again and its failed transpose fails again, so they are skipped. Skipping changes only the
// work charged; the swap search's random draws are still made, so the random stream is the
// same. Go's `math.Float64bits` comparison of the costs is `Object.is` here (a NaN payload is
// not kept in JavaScript).
// cspell:ignore optim

import type { RunContext, ScoreMemoStats } from '../layoutgraph/run-context.ts';
import { routingCosts } from '../layoutgraph/graph-costs.ts';
import type { Node } from '../layoutgraph/node.ts';
import { shuffle } from '../limits/optimization.ts';
import type { OptimizationWorkGuard } from '../limits/optimization.ts';
import { chargeOptimizerTranspose } from './optimization-guard.ts';
import { OptimizerCurrentScore } from './optimizer-move.ts';
import type { SizedOptimizer } from './sized-optimizer.ts';

/** Go's `optimizerStateStamp`: names a graph state. */
export interface OptimizerStateStamp {
  version: number;
  clock: number;
  turn: number;
  crossing: number;
}

/**
 * Go's `optimizerQuietNode`: for one graph node, the states in which its last swap search found
 * nothing and its last transpose failed without a change. Zero stamps match no state (epochs
 * start at 1).
 */
export interface OptimizerQuietNode {
  node: Node | undefined;
  noSwap: OptimizerStateStamp;
  noTranspose: OptimizerStateStamp;
}

/** Go's `optimizerQuietState`: a node's entry and the current state; no entry when the memo is off. */
export interface OptimizerQuietState {
  entry: OptimizerQuietNode | undefined;
  stamp: OptimizerStateStamp;
}

function zeroStamp(): OptimizerStateStamp {
  return { version: 0, clock: 0, turn: 0, crossing: 0 };
}

function newQuietNode(node: Node | undefined): OptimizerQuietNode {
  return { node, noSwap: zeroStamp(), noTranspose: zeroStamp() };
}

function stampsEqual(a: OptimizerStateStamp, b: OptimizerStateStamp): boolean {
  return (
    a.version === b.version &&
    a.clock === b.clock &&
    Object.is(a.turn, b.turn) &&
    Object.is(a.crossing, b.crossing)
  );
}

/**
 * Go's `(*sizedOptimizer).stateStamp`: the current state's stamp, or `undefined` when the memo is
 * off or suspended (its epoch and clock do not track every change then).
 */
export function stateStamp(optim: SizedOptimizer): OptimizerStateStamp | undefined {
  const memo = optim.scores;
  if (!memo.enabled || memo.suspended) return undefined;
  const costs = routingCosts(optim.g);
  return { version: memo.version, clock: memo.clock, turn: costs.turn, crossing: costs.crossing };
}

/** Go's `(*sizedOptimizer).quietState`: the entry of `node`, the graph node at `index`. */
export function quietState(optim: SizedOptimizer, index: number, node: Node): OptimizerQuietState {
  const stamp = stateStamp(optim);
  if (stamp === undefined) return { entry: undefined, stamp: zeroStamp() };
  const n = optim.g.nodes.length;
  if (optim.quiet.length !== n) {
    optim.quiet = Array.from({ length: n }, () => newQuietNode(undefined));
  }
  let entry = optim.quiet[index] as OptimizerQuietNode;
  if (entry.node !== node) {
    entry = newQuietNode(node);
    optim.quiet[index] = entry;
  }
  return { entry, stamp };
}

/** Go's `(*sizedOptimizer).unchanged`: whether the graph is still in the state `quiet` names. */
export function unchanged(optim: SizedOptimizer, quiet: OptimizerQuietState): boolean {
  const stamp = stateStamp(optim);
  return stamp !== undefined && quiet.entry !== undefined && stampsEqual(stamp, quiet.stamp);
}

/**
 * Go's `(*sizedOptimizer).swapCandidateUnlessQuiet`: `bestSwapCandidateAfterMove`, skipped when the
 * node's last swap search found nothing in the current state.
 */
export function swapCandidateUnlessQuiet(
  optim: SizedOptimizer,
  ctx: RunContext,
  node: Node,
  quiet: OptimizerQuietState,
  guard: OptimizationWorkGuard
): Node | undefined {
  const { entry } = quiet;
  if (entry !== undefined && stampsEqual(entry.noSwap, quiet.stamp)) {
    const stats = optim.scores.stats;
    if (stats?.verify !== true) {
      if (stats !== undefined) stats.quietSwaps++;
      skipSwapSearch(optim, guard);
      return undefined;
    }
    // Tests: search anyway; it must find nothing.
    stats.quietSwaps++;
    const candidate = optim.bestSwapCandidateAfterMove(ctx, node, guard);
    if (candidate !== undefined) {
      quietMismatch(
        stats,
        `node ${String(node.id)}: skipped swap search finds ${String(candidate.id)}`
      );
    }
    return candidate;
  }
  const candidate = optim.bestSwapCandidateAfterMove(ctx, node, guard);
  if (candidate === undefined && entry !== undefined && unchanged(optim, quiet)) {
    entry.noSwap = quiet.stamp;
  }
  return candidate;
}

/**
 * Go's `(*sizedOptimizer).transposeUnlessQuiet`: charges and runs `transposeTracked`, unless the
 * node's last transpose failed in the current state without changing it.
 */
export function transposeUnlessQuiet(
  optim: SizedOptimizer,
  ctx: RunContext,
  node: Node,
  quiet: OptimizerQuietState,
  guard: OptimizationWorkGuard
): boolean {
  const { entry } = quiet;
  const skip = entry !== undefined && stampsEqual(entry.noTranspose, quiet.stamp);
  const stats = optim.scores.stats;
  if (skip) {
    if (stats !== undefined) stats.quietTransposes++;
    if (stats?.verify !== true) return false;
  }
  chargeOptimizerTranspose(optim.g, node, optim.edgeAbductions, guard);
  const ok = optim.transposeTracked(ctx, node);
  guard.step();
  if (!ok && entry !== undefined && unchanged(optim, quiet)) {
    entry.noTranspose = quiet.stamp;
  } else if (skip && stats !== undefined) {
    // Tests: the skipped transpose must fail and change nothing.
    quietMismatch(
      stats,
      `node ${String(node.id)}: skipped transpose returns ${String(ok)} or changes the state`
    );
  }
  return ok;
}

/**
 * Go's `(*sizedOptimizer).skipSwapSearch`: stands for a swap search known to find nothing. It
 * makes the search's random draws (a shuffle of the graph's node indices, whose draws depend only
 * on the length) and drops the scores `moveNodeToBest` left for it. The swap search fills its
 * index array before it reads it, so the shuffle runs on a fresh one.
 */
export function skipSwapSearch(optim: SizedOptimizer, guard: OptimizationWorkGuard): void {
  optim.current = new OptimizerCurrentScore();
  const n = optim.g.nodes.length;
  shuffle(
    Array.from({ length: n }, () => 0),
    optim.randGenerator,
    guard
  );
}

/** Go's `(*sizedOptimizer).releaseQuiet`: drops the node references. */
export function releaseQuiet(optim: SizedOptimizer): void {
  optim.quiet = [];
}

/** Go's `(*scoreMemoStats).quietMismatch`: records a wrong skip (tests only). */
export function quietMismatch(stats: ScoreMemoStats, what: string): void {
  if (stats.mismatches === 0) stats.firstMismatch = what;
  stats.mismatches++;
}
