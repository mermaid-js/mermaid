// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/placementcost/label_counts_test.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/placementcost/label_counts_test.go
// (d2 411e9ce52). Go has a linear count and a map count and the test compares the first with
// the map; the port has the one count, `prepareNodeEdgeLength(...).labelCounts`, which this
// compares with a map count of its own replacements.

import { describe, expect, it } from 'vitest';
import { newPoint } from '../geo/point.ts';
import type { EdgeAbduction } from '../layoutgraph/cluster.ts';
import { addNodeUnchecked, connect, newGraph } from '../layoutgraph/graph.ts';
import { adjacent } from '../layoutgraph/node-geometry.ts';
import { newNode } from '../layoutgraph/node.ts';
import type { Node } from '../layoutgraph/node.ts';
import { prepareNodeEdgeLength } from './edge-length.ts';

describe('labeled edge pair counts', () => {
  it.each([0, 1, 5, 40, 64, 65, 100, 200])('match a map count with %i edges', (edges) => {
    const g = newGraph();
    const hub = newNode(1, 10, 10);
    hub.topLeft = newPoint(0, 0);
    addNodeUnchecked(g, hub);
    const neighbors: Node[] = [];
    for (let i = 0; i < 7; i++) {
      const neighbor = newNode(i + 2, 10, 10);
      neighbor.topLeft = newPoint(i * 30, 50);
      addNodeUnchecked(g, neighbor);
      neighbors.push(neighbor);
    }
    for (let i = 0; i < edges; i++) {
      const e =
        i % 3 === 0
          ? connect(g, neighbors[(i * 5) % 7] as Node, hub)
          : connect(g, hub, neighbors[(i * 3) % 7] as Node);
      if (i % 4 !== 3)
        e.label = { text: 'x', position: 0, width: 5, height: 5, positionFixed: false };
    }
    // A replacement with the same id as another node still shares its pair. Abductions give
    // the replacement: one for every fifth edge, with a copy of the neighbor.
    const abductions: EdgeAbduction[] = [];
    hub.edges.forEach((e, i) => {
      if (i % 5 !== 0) return;
      const adj = adjacent(hub, e);
      abductions.push({
        edge: e,
        originallyFrom: undefined,
        originallyTo: newNode(adj.id, 1, 1),
        currentFrom: e.from === hub ? hub : adj,
        currentTo: e.to === hub ? hub : adj,
      });
    });
    const prep = prepareNodeEdgeLength(hub, { includeNodeSizes: true, edgeAbductions: abductions });
    expect(prep.labelCounts).toHaveLength(hub.edges.length);
    const want = new Map<string, number>();
    hub.edges.forEach((e, i) => {
      if (e.label === undefined) return;
      const key = `${(prep.nRepl[i] as Node).id}:${(prep.aRepl[i] as Node).id}`;
      want.set(key, (want.get(key) ?? 0) + 1);
    });
    hub.edges.forEach((e, i) => {
      const expected =
        e.label === undefined
          ? 0
          : want.get(`${(prep.nRepl[i] as Node).id}:${(prep.aRepl[i] as Node).id}`);
      expect(prep.labelCounts[i], `edge ${i}`).toBe(expected);
    });
    // Without sizes nothing is counted.
    expect(prepareNodeEdgeLength(hub, {}).labelCounts.every((c) => c === 0)).toBe(true);
  });
});
