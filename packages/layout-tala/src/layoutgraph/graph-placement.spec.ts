// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/layoutgraph/graph_test.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/layoutgraph/graph_test.go (d2 411e9ce52):
// TestCopyEntitiesFrom. Go has no unit test in layoutgraph of `WouldOverlapWithWorkGuard`,
// `SyncNestedGeometry` or `AllDescendantNodes`.
import { describe, expect, it } from 'vitest';
import type { Cluster } from './cluster.ts';
import { newGraph } from './graph.ts';
import { copyEntitiesFrom } from './graph-placement.ts';
import { newNode } from './node.ts';
import type { Sequence } from './sequence.ts';

describe('copyEntitiesFrom', () => {
  it('shares the entity maps (TestCopyEntitiesFrom)', () => {
    const g1 = newGraph();
    g1.containers.set(newNode(1, 1, 1), []);
    // Go's zero `Cluster{}` and `Sequence{}`: only identity matters here.
    g1.clusters.set(newNode(2, 1, 1), {} as Cluster);
    g1.trees.set(newNode(4, 1, 1), []);
    g1.sequences.set(newNode(5, 1, 1), {} as Sequence);

    const g2 = newGraph();
    copyEntitiesFrom(g2, g1);

    expect(g2.containers).toBe(g1.containers);
    expect(g2.clusters).toBe(g1.clusters);
    expect(g2.trees).toBe(g1.trees);
    expect(g2.sequences).toBe(g1.sequences);
  });
});
