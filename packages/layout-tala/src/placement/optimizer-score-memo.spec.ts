// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/placement/optimizer_search3_test.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/placement/optimizer_search3_test.go (d2
// 411e9ce52): `TestScoreMemoTableMatchesMap`; and from optimizer_score_table_test.go: the size
// check of `TestScoreTableCacheBounded`.
//
// Not ported: the rest of `TestScoreTableCacheBounded` and
// `TestScoreTableCacheAfterPlacementsAndConcurrentUse`, tests of Go's bounded table cache and
// of goroutines (the port allocates each table and has no cache, see the source header).
// optimizer_score_memo_test.go has no tests: its `checkScoreMemoHit` checks memo hits, which the
// port never has (its `usable` answers no, as Go's does without a cancellable context).
import { describe, expect, it } from 'vitest';
import { GoRand } from '../go-rand/index.ts';
import { newNode } from '../layoutgraph/node.ts';
import type { Node } from '../layoutgraph/node.ts';
import { newRunContext } from '../layoutgraph/run-context.ts';
import { getScoreTable, OptimizerScoreMemo, SCORE_MEMO_EMPTY } from './optimizer-score-memo.ts';
import type { OptimizerScoreSlot } from './optimizer-score-memo.ts';

interface Entry {
  slot: OptimizerScoreSlot;
  /** The number of moves when stored. */
  moves: number;
}

function sameSlot(got: OptimizerScoreSlot, want: OptimizerScoreSlot | undefined): boolean {
  if (want === undefined) return got.level === SCORE_MEMO_EMPTY && got.node === undefined;
  return (
    got.node === want.node &&
    got.x === want.x &&
    got.y === want.y &&
    got.turn === want.turn &&
    got.crossing === want.crossing &&
    got.level === want.level &&
    got.score === want.score &&
    got.columnCrossing === want.columnCrossing &&
    got.symmetry === want.symmetry
  );
}

describe('score memo', () => {
  it('hands out cleared tables of the asked size (TestScoreTableCacheBounded)', () => {
    for (let size = 64; size <= 64 << 9; size *= 2) {
      const table = getScoreTable(size);
      expect(table.slots).toHaveLength(size);
      expect(table.slots.every((slot) => slot.version === 0 && slot.node === undefined)).toBe(true);
    }
  });

  it('matches a map of live entries (TestScoreMemoTableMatchesMap)', () => {
    const random = new GoRand(5);
    // Shared ids collide in the hash.
    const nodes = Array.from({ length: 40 }, (_, i) => newNode(i % 7, 10, 10));
    const memo = new OptimizerScoreMemo();
    memo.enable(newRunContext('test'));
    let reference = new Map<string, Entry>();
    const keyOf = (node: Node, x: number, y: number): string =>
      `${String(nodes.indexOf(node))},${String(x)},${String(y)}`;
    const moves: Node[] = [];
    const valid = (e: Entry): boolean => moves.slice(e.moves).every((m) => m === e.slot.node);
    let rebuilt = 0;
    let mismatch: string | undefined;
    for (let op = 0; op < 300000 && mismatch === undefined; op++) {
      const node = nodes[random.intn(nodes.length)] as Node;
      const x = random.intn(30);
      const y = random.intn(30);
      const turn = random.intn(2);
      const crossing = random.intn(2);
      const key = keyOf(node, x, y);
      const r = random.intn(1000);
      if (r < 3) {
        memo.invalidate();
        reference = new Map();
        moves.length = 0;
      } else if (r < 60) {
        // A few movers, often the same one again.
        const mover = nodes[random.intn(4)] as Node;
        memo.moved(mover);
        moves.push(mover);
      } else if (r < 500) {
        const level = 1 + random.intn(3);
        const score = random.intn(1000);
        const slots = memo.slots.length;
        const slot: OptimizerScoreSlot = {
          node,
          x,
          y,
          version: 0,
          clock: 0,
          turn,
          crossing,
          level,
          score,
          columnCrossing: score + 1,
          symmetry: score + 2,
        };
        memo.store({ ...slot });
        if (memo.slots.length !== slots) rebuilt++;
        const old = reference.get(key);
        if (
          old === undefined ||
          !valid(old) ||
          old.slot.level < level ||
          old.slot.turn !== turn ||
          old.slot.crossing !== crossing
        ) {
          reference.set(key, { slot, moves: moves.length });
        }
      } else {
        const got = memo.lookup(node, x, y, turn, crossing);
        let want = reference.get(key);
        if (
          want === undefined ||
          !valid(want) ||
          want.slot.turn !== turn ||
          want.slot.crossing !== crossing
        ) {
          want = undefined;
        }
        if (!sameSlot(got, want?.slot)) {
          mismatch = `op ${op}: lookup ${JSON.stringify({ ...got, node: got.node?.id })}`;
        }
      }
    }
    expect(mismatch).toBeUndefined();
    expect(memo.slots.length).toBeGreaterThan(64);
    expect(rebuilt).toBeGreaterThan(0);
  });
});
