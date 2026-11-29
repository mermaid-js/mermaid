// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/packing/combine_test.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/packing/combine_test.go (d2 411e9ce52):
// `TestCombineNearRespectsFixedAndAncestorObstacles` and
// `TestCombineSubgraphsMidLoopCancellationRestoresExactGeometry`. Go's probe cancels from the
// context once the node moved or its route changed; the port has no context, so the probe
// throws from the `CombineSubgraphs` guard's units at the same moment (#1473, review of #1503).
//
// Not ported: `TestCombineSubgraphsValidatesNodeOwnedTopologyAcrossSharedNilMaps` needs Go's
// topology preflight (`layoutgraph.Validate`), which #1479 ports.
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Box } from '../geo/box.ts';
import { newPoint } from '../geo/point.ts';
import { addNodeUnchecked, connect, newGraph } from '../layoutgraph/graph.ts';
import { WorkGuard } from '../limits/work.ts';
import { captureRoute, routeChanged, routeRestored } from './testing/pack-graphs.ts';
import { addNode } from '../layoutgraph/graph-validation.ts';
import { addNear, newNode } from '../layoutgraph/node.ts';
import { newRunContext } from '../layoutgraph/run-context.ts';
import { combineSubgraphs } from './combine.ts';

describe('combineSubgraphs', () => {
  it("places a near node on its target's only free side (TestCombineNearRespectsFixedAndAncestorObstacles)", () => {
    const fixed = newGraph();
    const moving = newGraph();
    const addFixed = (id: number, x: number, y: number) => {
      const node = addNode(fixed, newNode(id, 40, 40));
      node.fixedTopLeft = newPoint(x, y);
      node.topLeft = newPoint(x, y);
      return node;
    };
    const target = addFixed(1, 200, 200);
    addFixed(2, 260, 200);
    addFixed(3, 200, 260);
    const note = addNode(moving, newNode(4, 40, 40));
    note.topLeft = newPoint(0, 0);
    addNear(note, target);
    const above: Box = { topLeft: newPoint(200, 140), width: 40, height: 40 };

    combineSubgraphs(newRunContext('CombineSubgraphs'), newGraph(), [fixed, moving], [above]);

    expect(note.topLeft).toEqual({ x: 140, y: 200 });
    for (const node of fixed.nodes) expect(node.topLeft).toEqual(node.fixedTopLeft);
  });
});

describe('combineSubgraphs is atomic', () => {
  afterEach(() => vi.restoreAllMocks());

  it('restores the exact geometry when it fails after a move (TestCombineSubgraphsMidLoopCancellationRestoresExactGeometry)', () => {
    const first = newGraph();
    const firstNode = newNode(1, 1000, 1000);
    firstNode.topLeft = newPoint(100, 100);
    addNodeUnchecked(first, firstNode);
    const firstEdge = connect(first, firstNode, firstNode);
    firstEdge.points = [newPoint(100, 100), newPoint(150, 175)];
    const second = newGraph();
    for (let i = 0; i < 80; i++) {
      const node = newNode(i + 2, 1, 1);
      node.topLeft = newPoint(0, 0);
      addNodeUnchecked(second, node);
    }
    const originalTopLeft = firstNode.topLeft;
    const route = captureRoute(firstEdge);
    let observed = false;
    const probe = (guard: WorkGuard): void => {
      if (guard.location !== 'CombineSubgraphs') return;
      const moved =
        firstNode.topLeft !== originalTopLeft ||
        originalTopLeft.x !== 100 ||
        originalTopLeft.y !== 100 ||
        routeChanged(route);
      if (moved) {
        observed = true;
        throw new Error('TALA CombineSubgraphs probe');
      }
    };
    const step = WorkGuard.prototype.step;
    const add = WorkGuard.prototype.add;
    vi.spyOn(WorkGuard.prototype, 'step').mockImplementation(function (this: WorkGuard) {
      step.call(this);
      probe(this);
    });
    vi.spyOn(WorkGuard.prototype, 'add').mockImplementation(function (this: WorkGuard, units) {
      add.call(this, units);
      probe(this);
    });

    expect(() =>
      combineSubgraphs(newRunContext('CombineSubgraphs'), newGraph(), [first, second], [])
    ).toThrow('CombineSubgraphs');

    expect(observed).toBe(true);
    expect(firstNode.topLeft).toBe(originalTopLeft);
    expect(firstNode.topLeft).toEqual({ x: 100, y: 100 });
    expect(firstNode.graph).toBe(first);
    expect(routeRestored(route)).toBe(true);
    for (const node of second.nodes) expect(node.graph).toBe(second);
  });
});
