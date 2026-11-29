// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout), Copyright 2022 Terrastruct Inc.

// The work units of `PreprocessTrees` and `PlaceTrees` against Go's, at the boundary: the
// smallest work limit at which each succeeds. The expected values come from Go, with FMA off,
// through the overlay test in tools/tala-oracle/overlay (its README says how to run it), on the
// graphs of atomicity_test.go with every slice at its exact capacity, which is what the port's
// arrays are. Go's snapshot also charges slice capacity, so Go's own `treePreprocessReconnectGraph`
// (edge routes with capacity 4, tree nodes' edge lists grown by `append`) reports more, for example 819 for a line of 8; that is a property
// of Go's slices, not of the work counted here.
import { describe, expect, it } from 'vitest';
import type { Graph } from '../layoutgraph/graph.ts';
import { newRunContext } from '../layoutgraph/run-context.ts';
import { placeTreesWithWorkLimit, preprocessTreesWithWorkLimit } from './layout.ts';
import {
  manyBranchingPlacementTreesGraph,
  treePreprocessReconnectGraph,
} from './testing/tree-graphs.ts';

/** The smallest limit in `[0, 2^30]` at which `run` does not throw. */
function minimumLimit(build: () => Graph, run: (g: Graph, limit: number) => void): number {
  let lo = 0;
  let hi = 2 ** 30;
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2);
    try {
      run(build(), mid);
      hi = mid;
    } catch {
      lo = mid + 1;
    }
  }
  return lo;
}

describe('the minimum work limit equals Go', () => {
  it.each([
    [0, 91],
    [1, 153],
    [8, 797],
    [80, 33_017],
  ])('preprocessTreesWithWorkLimit on a line of %i: %i', (line, want) => {
    const build = (): Graph => treePreprocessReconnectGraph(line).g;
    expect(minimumLimit(build, preprocessTreesWithWorkLimit)).toBe(want);
  });

  it.each([
    [1, 1735],
    [4, 16_377],
    [12, 263_164],
  ])('placeTreesWithWorkLimit on %i trees: %i', (count, want) => {
    const build = (): Graph => manyBranchingPlacementTreesGraph(count).g;
    const run = (g: Graph, limit: number): void => {
      placeTreesWithWorkLimit(newRunContext('PlaceTreesTest'), g, undefined, limit);
    };
    expect(minimumLimit(build, run)).toBe(want);
  });
});
