// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/hierarchy/rank_fuzz_test.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/hierarchy/rank_fuzz_test.go (d2 411e9ce52):
// `FuzzRankDAG`, run on Go's seed corpus (vitest has no fuzzer).

import { describe, expect, it } from 'vitest';
import type { Node } from '../layoutgraph/node.ts';
import { rankDAG } from './rank.ts';
import { connectDirected, newDirectedGraph } from './testing/rank-graphs.ts';

const SEED_CORPUS: readonly (readonly number[])[] = [
  [1],
  [4, 0, 2, 255, 17, 83],
  [7, 1, 1, 1, 1, 1, 1, 1, 1, 1],
  // 0->1, 0->2, 2->3, 3->4 and 1->4: the last edge is slack with no tight replacement path,
  // which forces a simplex exchange.
  [3, 0, 0, 0, 0, 2, 0, 3, 0, 0, 0, 0, 0, 1, 0, 0],
];

/** The fuzz body: a random-parent tree plus byte-chosen edges, ranked, then ranked reversed. */
function fuzzRankDAG(data: readonly number[]): void {
  if (data.length === 0) return;
  const nodeCount = 2 + ((data[0] as number) % 7);
  const { g, nodes } = newDirectedGraph(nodeCount);
  let cursor = 1;
  const nextByte = (): number => data[cursor++ % data.length] as number;
  const connected = new Set<string>();
  const link = (from: number, to: number): void => {
    connectDirected(g, nodes[from] as Node, nodes[to] as Node, 1 + nextByte());
    connected.add(`${from},${to}`);
  };
  // A random-parent tree, not a chain: a chain gives every transitive edge a tight path.
  for (let to = 1; to < nodeCount; to++) link(nextByte() % to, to);
  for (let from = 0; from < nodeCount; from++) {
    for (let to = from + 1; to < nodeCount; to++) {
      if (connected.has(`${from},${to}`)) continue;
      if ((nextByte() & 1) !== 0) link(from, to);
    }
  }
  const first = rankDAG(g);
  for (const edge of g.edges) {
    const span = (first.nodeToLevel.get(edge.to) ?? 0) - (first.nodeToLevel.get(edge.from) ?? 0);
    expect(span, `edge ${edge.id}`).toBeGreaterThanOrEqual(1);
  }
  g.nodes.reverse();
  g.edges.reverse();
  for (const node of g.nodes) node.edges.reverse();
  const second = rankDAG(g);
  for (const node of nodes) {
    expect(second.nodeToLevel.get(node), `node ${node.id}`).toBe(first.nodeToLevel.get(node));
  }
}

describe('FuzzRankDAG', () => {
  for (const [i, data] of SEED_CORPUS.entries()) {
    it(`FuzzRankDAG seed ${i}`, () => fuzzRankDAG(data));
  }
});
