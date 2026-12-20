// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/placement/container_orientation_area_budget_test.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/placement/container_orientation_area_budget_test.go
// (d2 411e9ce52): TestContainerOrientationAreaBudgetRestoresCluster and
// TestContainerOrientationAreaBudgetAcceptsSmallerCluster.
import { describe, expect, it } from 'vitest';
import { ROW } from '../layoutgraph/cluster.ts';
import type { Cluster } from '../layoutgraph/cluster.ts';
import {
  captureNodes,
  footprintSize,
  newClusterContainerOrientationFixture,
  observeClusterTurn,
  orient,
  unrestoredNodes,
} from './container-orientation-spec-helpers.ts';

describe('orientSourceInterior area budget', () => {
  it('restores a cluster whose turn more than doubles the area (TestContainerOrientationAreaBudgetRestoresCluster)', () => {
    const { fixture: f, cluster } = newClusterContainerOrientationFixture(1000);
    const before = footprintSize(f.graph, f.root);
    const states = captureNodes(f);
    const oldCluster: Cluster = { ...cluster, nodes: [...cluster.nodes] };
    const oldCell = f.graph.cellSize;
    const observer = observeClusterTurn(cluster);
    orient(f);
    // The candidate must actually turn before it is rejected.
    expect(observer.observed).toBe(true);
    expect(unrestoredNodes(states)).toEqual([]);
    expect(f.graph.cellSize).toBe(oldCell);
    expect(f.graph.clusters.get(cluster.vessel)).toBe(cluster);
    // Go compares the whole struct: every field, the members by identity.
    for (const key of Object.keys(oldCluster) as (keyof Cluster)[]) {
      if (key === 'nodes') continue;
      expect(cluster[key], key).toBe(oldCluster[key]);
    }
    expect(cluster.nodes).toHaveLength(oldCluster.nodes.length);
    cluster.nodes.forEach((node, i) => expect(node).toBe(oldCluster.nodes[i]));
    expect(footprintSize(f.graph, f.root)).toEqual(before);
  });

  it('accepts a turn that grows the area less than twofold (TestContainerOrientationAreaBudgetAcceptsSmallerCluster)', () => {
    const { fixture: f, cluster } = newClusterContainerOrientationFixture(500);
    const before = footprintSize(f.graph, f.root);
    const oldCell = f.graph.cellSize;
    const rootSize = [f.root.width, f.root.height];
    orient(f);
    expect(cluster.arrangement).toBe(ROW);
    expect(cluster.desiredArrangement).toBe(ROW);
    expect(f.graph.cellSize).toBe(oldCell);
    expect([f.root.width, f.root.height]).toEqual(rootSize);
    const after = footprintSize(f.graph, f.root);
    // Modest area growth remains allowed.
    expect(after.width * after.height).toBeGreaterThan(before.width * before.height);
    expect(after.width * after.height).toBeLessThanOrEqual(2 * before.width * before.height);
    for (const n of cluster.nodes) expect([n.width, n.height]).toEqual([500, 40]);
  });
});
