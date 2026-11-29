// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/routing/ovg_index_resource_test.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/routing/ovg_index_resource_test.go (d2
// 411e9ce52), with the counted queries the build uses (`nearNodes` of the proximity index,
// `unobstructedCounted`) in place of Go's stepped ones, and the owner order of
// ovg_aligned_owners_test.go. Go's stepped queries charge a guard, and Go checks that a
// thousand of them fit a budget; the counted queries charge nothing themselves (their loops
// charge their units with `stepN`), so that check has no counterpart. The local and aggregate
// halves of `TestOVGIndexConstructionConsumesBudgetsAndCancels` are covered by the build
// guard's counts, which `ovg.spec.ts` of the conformance suite compares with the oracle's after
// every subgraph; its cancellation half has no counterpart, as the port has no context.
import { describe, expect, it } from 'vitest';
import { newPoint } from '../geo/point.ts';
import { GoRand } from '../go-rand/rand.ts';
import { connect, newGraph } from '../layoutgraph/graph.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { newNode } from '../layoutgraph/node.ts';
import type { Node } from '../layoutgraph/node.ts';
import { isPointNear } from '../layoutgraph/node-routing.ts';
import { newOVG } from './ovg.ts';
import { newOVGPortView, unobstructedCounted } from './ovg-fastpath.ts';
import { newOVGPointProximityIndex, newOVGPortIndex } from './ovg-index.ts';
import { newOVGNode } from './ovg-node.ts';
import type { OVGNode } from './ovg-node.ts';
import { defaultOVGBuildLimits, OVGBuildGuard } from './ovg-resource.ts';
import { newTestGuard, placedNode } from './spec-helpers.ts';

/** Go's `sparseOVGIndexGraph`: two nodes and an edge, and a thousand nodes far away. */
function sparseGraph(): Graph {
  const graph = newGraph();
  const source = placedNode(graph, 1, [40, 40], [0, 0]);
  const target = placedNode(graph, 2, [40, 40], [200, 0]);
  connect(graph, source, target);
  for (let i = 0; i < 1000; i++) placedNode(graph, i + 3, [40, 40], [10000, i * 100]);
  return graph;
}

describe('OVG indexes', () => {
  it('keep only the nodes that can be near a line', () => {
    const graph = sparseGraph();
    const guard = new OVGBuildGuard({ ...defaultOVGBuildLimits(), work: 10_000 });
    const index = newOVGPointProximityIndex(graph, [20], guard);
    expect(index.byX.get(20)).toEqual([graph.nodes[0]]);
    for (let i = 0; i < 1000; i++) {
      const point = newPoint(20, i - 100);
      const near = (index.byX.get(20) ?? []).some((node) => isPointNear(node, point));
      expect(near).toBe(newTestGuard().pointNearGraphNode(graph, point));
    }
  });

  it.each([false, true])('see ports past the irrelevant nodes (blocked: %s)', (blocked) => {
    const graph = sparseGraph();
    if (blocked) placedNode(graph, 1003, [20, 40], [80, 0]);
    const ovg = newOVG(graph.nodes);
    ovg.ports.set(graph.nodes[0] as Node, [newOVGNode(newPoint(40, 20))]);
    ovg.ports.set(graph.nodes[1] as Node, [newOVGNode(newPoint(200, 20))]);
    const guard = new OVGBuildGuard({ ...defaultOVGBuildLimits(), work: 20_000 });
    const index = newOVGPortIndex(ovg.ports, graph, new Set(), guard);
    const view = newOVGPortView(ovg, index);
    const candidate = newPoint(120, 20);
    const [unobstructed] = unobstructedCounted(
      view,
      candidate,
      index.ownersByX.get(candidate.x),
      index.ownersByY.get(candidate.y),
      2
    );
    expect(unobstructed).toBe(!blocked);
  });

  it('number owners by id and list the aligned owners in that order', () => {
    const rng = new GoRand(53n);
    const ports = new Map<Node, OVGNode[]>();
    for (let i = 64; i >= 1; i--) {
      const owner = newNode(i, 40, 40);
      const list: OVGNode[] = [];
      for (let k = 0; k < 9; k++) {
        list.push(newOVGNode(newPoint(rng.intn(11) - 5, rng.intn(11) - 5)));
      }
      ports.set(owner, list);
    }
    const index = newOVGPortIndex(ports, undefined, new Set(), newTestGuard());
    expect(index.owners.map((owner) => owner.id)).toEqual(
      Array.from({ length: 64 }, (_, i) => i + 1)
    );
    for (let x = -6; x <= 6; x++) {
      const want = index.owners.flatMap((owner, i) =>
        (ports.get(owner) ?? []).some((port) => port.point.x === x) ? [i] : []
      );
      expect([...new Set(index.ownersByX.get(x) ?? [])]).toEqual(want);
    }
  });
});
