// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/placement/gap_noop_replay_test.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/placement/gap_noop_replay_test.go
// (d2 411e9ce52): `TestNearestBetweenConnectedMatchesOrderedList`.
// cspell:ignore gapreduction
import { describe, expect, it } from 'vitest';
import { newPoint } from '../geo/point.ts';
import { GoRand } from '../go-rand/rand.ts';
import {
  addNewNodeToContainer,
  addNodeUnchecked,
  connect,
  newGraph,
} from '../layoutgraph/graph.ts';
import { nearestSharedAncestor } from '../layoutgraph/node-geometry.ts';
import { connectedNodes } from '../layoutgraph/node-reachability.ts';
import { newNode } from '../layoutgraph/node.ts';
import type { Node } from '../layoutgraph/node.ts';
import { nearestBetween, nearestBetweenConnected } from './gapreduction-between.ts';

function pick(random: GoRand, nodes: readonly Node[]): Node {
  return nodes[random.intn(nodes.length)] as Node;
}

/** One seed of the Go test: a random graph, then 30 random queries in every direction. */
function checkSeed(seed: number): void {
  const random = new GoRand(seed);
  const graph = newGraph();
  let id = 1;
  const containers: Node[] = [];
  for (let i = 0; i < 3; i++) {
    const container = newNode(id++, 400, 400);
    container.topLeft = newPoint(random.intn(4) * 500, 0);
    addNodeUnchecked(graph, container);
    containers.push(container);
  }
  const nodes: Node[] = [];
  for (let i = 0; i < 45; i++) {
    const node = newNode(id++, 20, 20);
    // A coarse grid makes equal coordinates, i.e. ties, common.
    node.topLeft = newPoint(random.intn(8) * 50, random.intn(8) * 50);
    const parent = random.intn(4);
    if (parent < 3) addNewNodeToContainer(graph, containers[parent], node);
    else addNodeUnchecked(graph, node);
    nodes.push(node);
  }
  for (let i = 0; i < 60; i++) {
    const a = pick(random, nodes);
    const b = pick(random, nodes);
    if (a !== b) connect(graph, a, b);
  }
  for (const node of graph.nodes) node.graph = graph;
  for (let i = 0; i < 30; i++) {
    const behind = pick(random, nodes);
    const ahead = pick(random, nodes);
    if (behind === ahead) continue;
    const excluded = [behind];
    if (random.intn(3) === 0) excluded.push(pick(random, nodes));
    const inContainer = nearestSharedAncestor(behind, ahead);
    for (const isHorizontal of [true, false]) {
      for (const forwards of [true, false]) {
        const ordered = connectedNodes(ahead, excluded, graph);
        const want = nearestBetween(ordered, behind, ahead, inContainer, isHorizontal, forwards);
        const got = nearestBetweenConnected(ahead, excluded, graph, behind, inContainer, {
          isHorizontal,
          forwards,
        });
        expect(got, `seed ${seed}`).toBe(want);
      }
    }
  }
}

describe('nearestBetweenConnected', () => {
  it('picks what nearestBetween picks over the ordered list (TestNearestBetweenConnectedMatchesOrderedList)', () => {
    for (let seed = 1; seed <= 40; seed++) checkSeed(seed);
  });
});
