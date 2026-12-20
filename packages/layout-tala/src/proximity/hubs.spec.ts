// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/proximity), Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/proximity (d2 411e9ce52):
// TestAddHubsFindsLeafSpokesInSameContainer of proximity_test.go and
// TestAddHubsMidLoopCancellationIsAtomic of hubs_cancellation_test.go. Go cancels on the
// second context poll; here the work limit ends the scan at the same place.
import { describe, expect, it } from 'vitest';
import { newPoint } from '../geo/point.ts';
import {
  addNewNodeToContainer,
  addNodeUnchecked,
  connect,
  newGraph,
} from '../layoutgraph/graph.ts';
import { newNode } from '../layoutgraph/node.ts';
import type { Node } from '../layoutgraph/node.ts';
import { WorkGuard, WorkLimitError } from '../limits/work.ts';
import { addHubs } from './hubs.ts';

describe('AddHubs', () => {
  it('TestAddHubsFindsLeafSpokesInSameContainer', () => {
    const graph = newGraph();
    const [hub, spoke, connected, other] = [1, 2, 3, 4].map((id) => newNode(id, 10, 10));
    for (const node of [hub, spoke, connected, other] as Node[]) {
      addNewNodeToContainer(graph, undefined, node);
    }
    connect(graph, hub as Node, spoke as Node);
    connect(graph, hub as Node, connected as Node);
    connect(graph, connected as Node, other as Node);
    addHubs(graph);
    expect(graph.hubs.get(hub as Node)).toEqual([spoke]);
    // connected has a leaf too (other) and a second connection: it is a hub as well.
    expect(graph.hubs.get(connected as Node)).toEqual([other]);
  });

  it('TestAddHubsMidLoopCancellationIsAtomic: a scan that fails keeps the old hubs', () => {
    const graph = newGraph();
    for (let index = 0; index < 130; index++) {
      const node = newNode(index + 1, 10, 10);
      node.topLeft = newPoint(index * 20, 0);
      addNodeUnchecked(graph, node);
    }
    const hubs = graph.hubs;
    hubs.set(graph.nodes[0] as Node, [graph.nodes[1] as Node]);
    const step = WorkGuard.prototype.step;
    WorkGuard.prototype.step = function (this: WorkGuard) {
      if (this.location === 'AddHubs' && this.used >= 64) throw new WorkLimitError('AddHubs', 64);
      step.call(this);
    };
    try {
      expect(() => addHubs(graph)).toThrow(/AddHubs/);
    } finally {
      WorkGuard.prototype.step = step;
    }
    expect(graph.hubs).toBe(hubs);
    expect(graph.hubs.size).toBe(1);
    expect(graph.hubs.get(graph.nodes[0] as Node)?.[0]).toBe(graph.nodes[1]);
  });
});
