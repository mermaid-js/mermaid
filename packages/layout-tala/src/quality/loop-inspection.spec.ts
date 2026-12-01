// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/quality/loop_inspection_test.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/quality/loop_inspection_test.go (d2 411e9ce52).
import { describe, expect, it } from 'vitest';
import { newPoint } from '../geo/point.ts';
import { Orientation } from '../geo/orientation.ts';
import { addNodeUnchecked, connect, newGraph } from '../layoutgraph/graph.ts';
import { newNode, setShape } from '../layoutgraph/node.ts';
import {
  EDGE_ROUTE,
  LoopInspection,
  NODE_BODY,
  NODE_TEXT,
  SOURCE_TEXT,
  TARGET_TEXT,
} from './loop-inspection.ts';
import { inspectLoopClearance } from './loop-inspection-clearance.ts';

describe('LoopInspection', () => {
  it('keeps existing clearances (TestLoopRepairKeepsExistingClearances)', () => {
    const node = { id: 1, part: NODE_BODY };
    const route = { id: 3, part: EDGE_ROUTE };
    const source = { id: 3, part: SOURCE_TEXT };
    const target = { id: 3, part: TARGET_TEXT };
    const before = new LoopInspection();
    before.add(node, route, 1, true);
    before.add(source, target, 1, true);
    before.add({ id: 4, part: EDGE_ROUTE }, route, 1, false);

    const after = new LoopInspection();
    after.add(target, source, 1, true);
    expect(after.improves(before)).toBe(true);
    for (const replacement of [
      { id: 2, part: NODE_BODY },
      { id: 3, part: NODE_TEXT },
      { id: 5, part: EDGE_ROUTE },
    ]) {
      const candidate = new LoopInspection();
      candidate.add(replacement, route, 1, false);
      expect(candidate.improves(before)).toBe(false);
    }
    after.add(route, { id: 4, part: EDGE_ROUTE }, 2, false);
    expect(after.improves(before)).toBe(false);
  });

  it('gives up past 4096 pairs, and an incomplete comparison never wins', () => {
    const many = new LoopInspection();
    for (let i = 0; i < 4096; i++) many.add({ id: i, part: 0 }, { id: i, part: 1 }, 1, true);
    expect(many.incomplete).toBe(false);
    many.add({ id: 1, part: 0 }, { id: 1, part: 1 }, 1, true);
    expect(many.incomplete).toBe(false);
    many.add({ id: 9999, part: 0 }, { id: 9999, part: 1 }, 1, true);
    expect(many.incomplete).toBe(true);
    expect(many.loopConflicts).toBe(0);
    expect(new LoopInspection().preserves(many)).toBe(false);
    expect(many.preserves(new LoopInspection())).toBe(false);
  });

  it('ignores a zero count', () => {
    const s = new LoopInspection();
    s.add({ id: 1, part: 0 }, { id: 2, part: 0 }, 0, true);
    expect(s.pairs.size).toBe(0);
  });

  it('uses nonrectangular bounds only as a veto (TestLoopInspectionUsesNonrectangularBoundsOnlyAsVeto)', () => {
    const g = newGraph();
    const host = newNode(1, 40, 40);
    addNodeUnchecked(g, host);
    host.topLeft = newPoint(0, 0);
    const obstacle = newNode(2, 40, 40);
    addNodeUnchecked(g, obstacle);
    setShape(obstacle, 'Diamond');
    obstacle.topLeft = newPoint(10, 10);
    host.loopOffsets = new Map([[Orientation.Top, 30]]);
    const before = inspectLoopClearance(g);
    expect(before.loopConflicts).toBe(0);
    expect(before.pairs.size).toBe(1);
    const e = connect(g, host, obstacle);
    e.isCurve = true;
    expect(inspectLoopClearance(g).incomplete).toBe(true);
  });

  it('rejects a missing graph', () => {
    expect(() => inspectLoopClearance(undefined)).toThrow(/nil graph/);
  });
});
