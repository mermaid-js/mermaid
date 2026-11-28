// Ported from d2 d2layouts/d2talalayout/internal/trees/direction_order_test.go and
// atomicity_test.go (d2 411e9ce52): the direction-order check at the end of
// `TestPlacementTreesInDirectionOrder`, and `TestPlaceTreesCalibratedBudgetBoundsMeasuredStress`.
//
// Not ported until #1469 ports `Preprocess` and `extractTrees`, which build their input: the
// placement-tree loop of `TestPlacementTreesInDirectionOrder`, placement_test.go
// (`TestBuildPlacementTreesForIsolatedTree`), placement_correctness_test.go
// (`TestPlacementTreesDoNotMergeDisconnectedSentinels`), domain_test.go (`TestPlaceTreesMixed`)
// and atomicity_test.go's `TestPlaceTrees…` work-limit and stress tests. The cancellation and
// panic probes of atomicity_test.go are not ported: the port has no cancellation.
import { describe, expect, it } from 'vitest';
import type { Tree } from '../layoutgraph/tree.ts';
import { MAX_PLACE_TREES_WORK_UNITS } from '../limits/work.ts';
import { sortedTreeDirections } from './layout.ts';
import { BIDIRECTIONAL, INWARDS, OUTWARDS } from './types.ts';
import type { TreeEdgeDirection } from './types.ts';

describe('sortedTreeDirections', () => {
  it('orders Outwards, Inwards, Bidirectional, then others (TestPlacementTreesInDirectionOrder)', () => {
    // Go's test adds a direction that is not one of the constants.
    const other = 'Other' as TreeEdgeDirection;
    const byDirection = new Map<TreeEdgeDirection, Tree[]>([
      [BIDIRECTIONAL, []],
      [INWARDS, []],
      [OUTWARDS, []],
      [other, []],
    ]);
    expect(sortedTreeDirections(byDirection)).toEqual([OUTWARDS, INWARDS, BIDIRECTIONAL, other]);
  });
});

describe('the PlaceTrees budget', () => {
  it('admits representative work and bounds hostile work (TestPlaceTreesCalibratedBudgetBoundsMeasuredStress)', () => {
    const measuredWide64Work = 22_133_252;
    const measuredWide96Work = 69_067_924;
    expect(MAX_PLACE_TREES_WORK_UNITS).toBeGreaterThanOrEqual(3 * measuredWide64Work);
    expect(MAX_PLACE_TREES_WORK_UNITS).toBeLessThan(measuredWide96Work);
  });
});
