// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout), Copyright 2022 Terrastruct Inc.

// `Pack` against Go on 1,500 random graphs: the graphs of Go's
// `TestPackCandidateOrderingMatchesPlainLoop` (`orderingGraph`, built from Go's `math/rand`
// stream), with containers, outside labels, icons, pins, edges with minimum sizes and, in a
// third of them, routes. `testing/go-ordering-graphs.txt` is what Go printed for each seed,
// from tools/tala-oracle/overlay/packing_ordering_test.go.txt run with FMA off: the units
// `Pack`'s guard charged, the first 16 hex digits of the SHA-256 of Go's
// `orderingFingerprint` after the pack, and the error or `ok`.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { MAX_BIN_PACK_WORK_UNITS } from '../limits/work.ts';
import { newRunContext } from '../layoutgraph/run-context.ts';
import { packAtomic } from './binpack.ts';
import { newWorkGuard } from './guard.ts';
import { goFingerprint, orderingGraph } from './testing/ordering-graphs.ts';

const lines = readFileSync(join(import.meta.dirname, 'testing', 'go-ordering-graphs.txt'), 'utf8')
  .trimEnd()
  .split('\n');

function packSeed(seed: number): string {
  const graph = orderingGraph(seed);
  const guard = newWorkGuard(MAX_BIN_PACK_WORK_UNITS);
  let result = 'ok';
  try {
    packAtomic(newRunContext('BinPack'), graph.g, graph.root, guard);
  } catch (error) {
    result = error instanceof Error ? error.message : String(error);
  }
  const hash = createHash('sha256').update(goFingerprint(graph)).digest('hex').slice(0, 16);
  return `${seed}\t${guard.used}\t${hash}\t${result}`;
}

describe('pack on Go’s random graphs', () => {
  it('has a line for each of the 1,500 seeds', () => {
    expect(lines).toHaveLength(1500);
  });

  it('leaves the geometry Go leaves and charges the units Go charges', { timeout: 120_000 }, () => {
    const mismatches = lines.filter((line, i) => packSeed(i + 1) !== line);
    expect(mismatches).toEqual([]);
  });
});
