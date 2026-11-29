// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/placement/optimizer_unoccupied.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/placement/optimizer_unoccupied.go (d2
// 411e9ce52): `optimizerCheckedSet`, `findClosestUnoccupiedDistanceCounted` and the frame of
// `optimizerUnoccupiedSearch`.
//
// Go answers the sized optimizer's closest-unoccupied search, and the canMove checks of the
// `moveNodeToBest` that follows it, from a scan table and a point memo, adds up the units the
// stepped walk would charge and charges them with one `Add`; on a rejection, or wherever it
// does not model a branch, it runs the stepped walk from the same guard state. Its results,
// errors and guard state are those of the stepped walk, so the port runs the stepped walk
// (`findClosestUnoccupiedDistanceStepped`) and the stepped canMove checks: the scan table
// (`optimizerScanTable`, `optimizerScanEntry.orientation`, `deltaAt`, `scan`), the point memo
// and grid, and the counted walk (`evaluate`, `point`, `canMove`, `round`, `pointOccupied`,
// `findUnoccupied`, `run`, `centerGrid`) are not ported. `OptimizerUnoccupiedSearch` is kept
// as a search that is never prepared, so that the sized optimizer's callers read as Go's.
// cspell:ignore optim

import type { Point } from '../geo/point.ts';
import type { Node } from '../layoutgraph/node.ts';
import type { OptimizationWorkGuard } from '../limits/optimization.ts';
import { findClosestUnoccupiedDistanceStepped } from './sized-optimizer-search.ts';
import type { SizedOptimizer } from './sized-optimizer.ts';

/** The map key of a point whose components are not NaN; -0 and +0 give the same key. */
export function pointKey(x: number, y: number): string {
  return `${x},${y}`;
}

/**
 * Go's `optimizerCheckedSet`: the raw ring offsets one node's closest-unoccupied searches have
 * examined, with the semantics of Go's `map[geo.Point]struct{}`: components compare with `==`
 * (so -0 equals +0), a key with a NaN component is never found and every insertion of one adds
 * an entry. Keys are kept in insertion order so a search can be rolled back. Go's open-addressing
 * table (`index`, `rehash`) is a `Map` here.
 */
export class OptimizerCheckedSet {
  private keys: Point[] = [];
  private readonly slots = new Map<string, number>();

  /** Go's `len`. */
  len(): number {
    return this.keys.length;
  }

  /** Go's `reset`. */
  reset(): void {
    this.keys = [];
    this.slots.clear();
  }

  /** Go's `has`. */
  has(x: number, y: number): boolean {
    if (Number.isNaN(x) || Number.isNaN(y)) return false;
    return this.slots.has(pointKey(x, y));
  }

  /** Go's `add`: inserts a key that `has` reported absent. */
  add(x: number, y: number): void {
    this.keys.push({ x, y });
    // A NaN key is counted and never found again, like a NaN map key.
    if (Number.isNaN(x) || Number.isNaN(y)) return;
    this.slots.set(pointKey(x, y), this.keys.length - 1);
  }

  /** Go's `truncate`: drops every key inserted after the first `n`. */
  truncate(n: number): void {
    if (n >= this.keys.length) return;
    this.keys.length = n;
    this.slots.clear();
    for (const [i, key] of this.keys.entries()) {
      if (!Number.isNaN(key.x) && !Number.isNaN(key.y)) this.slots.set(pointKey(key.x, key.y), i);
    }
  }
}

/** Go's `optimizerScanEntry`: one graph node as the counted overlap scan sees it. */
export interface OptimizerScanEntry {
  left: number;
  top: number;
  right: number;
  bottom: number;
  reachRight: number;
  reachBottom: number;
  kind: number;
  node: Node | undefined;
}

/**
 * Go's `optimizerUnoccupiedSearch`, never prepared: the counted checks are not ported (see the
 * file comment), so `prepare` reports false, as Go's does when `countedUnoccupiedUsable` is
 * false, and every caller takes the stepped path.
 */
export class OptimizerUnoccupiedSearch {
  readonly table: { entries: OptimizerScanEntry[] } = { entries: [] };

  /** Go's `prepare`: false, the counted checks are not used. */
  prepare(_optim: SizedOptimizer, _node: Node): boolean {
    return false;
  }

  /** Go's `preparedFor`: never, since `prepare` never succeeds. */
  preparedFor(_optim: SizedOptimizer, _node: Node): boolean {
    return false;
  }

  /** Go's `release`: nothing is held. */
  release(): void {
    this.table.entries = [];
  }
}

/**
 * Go's `(*sizedOptimizer).findClosestUnoccupiedDistanceCounted`: the closest ring around `p`
 * with an unoccupied placement for `node`. Go's counted search has the stepped search's result,
 * error and guard state; the port runs the stepped search.
 */
export function findClosestUnoccupiedDistanceCounted(
  optim: SizedOptimizer,
  node: Node,
  p: Point,
  minimizingSelf: boolean,
  checked: OptimizerCheckedSet | undefined,
  guard: OptimizationWorkGuard
): number {
  return findClosestUnoccupiedDistanceStepped(optim, { node, p, minimizingSelf, checked }, guard);
}
