// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/trees/direction_order_test.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/trees/direction_order_test.go and
// atomicity_test.go (d2 411e9ce52): the direction-order check at the end of
// `TestPlacementTreesInDirectionOrder`, and `TestPlaceTreesCalibratedBudgetBoundsMeasuredStress`.
// The rest of the Go tests of this code are in layout-extract.spec.ts and atomicity.spec.ts.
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
