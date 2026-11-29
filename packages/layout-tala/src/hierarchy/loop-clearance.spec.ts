// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/hierarchy/loop_clearance_test.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/hierarchy/loop_clearance_test.go (d2 411e9ce52).
import { describe, expect, it } from 'vitest';
import { Orientation } from '../geo/orientation.ts';
import { newPoint } from '../geo/point.ts';
import { MIN_PORT_CLEARANCE } from '../layoutgraph/geometry-policy.ts';
import { addNode } from '../layoutgraph/graph-validation.ts';
import { newGraph } from '../layoutgraph/graph.ts';
import { newNode } from '../layoutgraph/node.ts';
import { WorkGuard } from '../limits/work.ts';
import type { ByLevel } from './crossing.ts';
import { clearLoopRanks } from './loop-clearance.ts';
import { newPlacementNode } from './placement-node.ts';

describe('loop_clearance_test.go', () => {
  it('TestLoopRankClearanceMovesFollowingBlocksTogether', () => {
    const g = newGraph();
    const previous = addNode(g, newNode(1, 60, 60));
    const host = addNode(g, newNode(2, 60, 60));
    const child = addNode(g, newNode(3, 10, 10));
    const following = addNode(g, newNode(4, 60, 60));
    previous.topLeft = newPoint(0, 0);
    host.topLeft = newPoint(0, 70);
    child.topLeft = newPoint(15, 85);
    following.topLeft = newPoint(0, 190);
    host.loopOffsets = new Map([[Orientation.Top, 55]]);
    host.isContainer = true;
    child.container = host;
    g.containers.set(host, [child]);
    const levels: ByLevel = new Map([
      [0, [newPlacementNode(0, previous)]],
      [1, [newPlacementNode(1, host)]],
      [2, [newPlacementNode(2, following)]],
    ]);
    clearLoopRanks(g, levels, Orientation.Bottom, new WorkGuard('test loop clearance', 1000));
    expect(host.topLeft.y - 55).toBe(60 + MIN_PORT_CLEARANCE);
    expect(child.topLeft.y - host.topLeft.y).toBe(15);
    expect(following.topLeft.y - host.topLeft.y).toBe(120);
    expect(() =>
      clearLoopRanks(g, levels, Orientation.Bottom, new WorkGuard('test loop clearance', 1))
    ).toThrow(/exceeds limit/);
  });
});
