// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/packing/candidate_order_test.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/packing/candidate_order_test.go (d2 411e9ce52):
// `TestPackCandidateOrderingMatchesPlainLoop`, on Go's 1,500 graphs (`testing/ordering-graphs.ts`).
import { describe, expect, it } from 'vitest';
import { newRunContext } from '../layoutgraph/run-context.ts';
import { pack } from './binpack.ts';
import { fingerprint, orderingGraph } from './testing/ordering-graphs.ts';

/** Packs Go's graph of `seed`, with or without the ordering: the error and the geometry. */
function run(seed: number, disabled: boolean): { error: string; geometry: unknown[] } {
  const graph = orderingGraph(seed);
  let error = '';
  try {
    pack(newRunContext('BinPack'), graph.g, graph.root, { candidateOrderingDisabled: disabled });
  } catch (thrown) {
    error = thrown instanceof Error ? thrown.message : String(thrown);
  }
  return { error, geometry: fingerprint(graph) };
}

describe('the candidate ordering', () => {
  // 3,000 packs of up to 50 nodes: several seconds.
  it(
    'leaves what the plain loop leaves (TestPackCandidateOrderingMatchesPlainLoop)',
    { timeout: 120_000 },
    () => {
      let moved = 0;
      for (let seed = 1; seed <= 1500; seed++) {
        const before = fingerprint(orderingGraph(seed));
        const ordered = run(seed, false);
        const plain = run(seed, true);
        expect(ordered, `seed ${seed}`).toStrictEqual(plain);
        if (plain.error !== '' || JSON.stringify(plain.geometry) !== JSON.stringify(before)) {
          moved++;
        }
      }
      expect(moved).toBeGreaterThanOrEqual(300);
    }
  );
});
