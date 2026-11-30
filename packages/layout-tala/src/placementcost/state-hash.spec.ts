// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/placementcost/state_hash_test.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/placementcost/state_hash_test.go
// (d2 411e9ce52). Go compares its inline FNV-1a with `hash/fnv`; the reference here is a BigInt
// FNV-1a over the same bytes.

import { describe, expect, it } from 'vitest';
import { float64bits } from '../go-math/index.ts';
import { newPoint } from '../geo/point.ts';
import type { EdgeAbduction } from '../layoutgraph/cluster.ts';
import { computeCellSize } from '../layoutgraph/graph-cell-size.ts';
import type { RoutingCostState } from '../layoutgraph/graph-costs.ts';
import { addNewNodeToContainer, connect, newGraph } from '../layoutgraph/graph.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { entityId } from '../layoutgraph/id.ts';
import type { EntityId } from '../layoutgraph/id.ts';
import { newNode } from '../layoutgraph/node.ts';
import type { Node } from '../layoutgraph/node.ts';
import type { EdgeLengthOptions } from './edge-length.ts';
import { placementEdgeLengthState } from './graph.ts';

const MASK = (1n << 64n) - 1n;
const PRIME = 1099511628211n;

function fnv64a(bytes: number[]): bigint {
  let h = 14695981039346656037n;
  for (const b of bytes) h = ((h ^ BigInt(b)) * PRIME) & MASK;
  return h;
}

function word(value: bigint): number[] {
  const out: number[] = [];
  for (let i = 0n; i < 8n; i++) out.push(Number((value >> (8n * i)) & 0xffn));
  return out;
}

function idWord(id: EntityId): number[] {
  return word(BigInt.asUintN(64, BigInt(id)));
}

/** Go's `referenceEdgeLengthState`, the original `hash/fnv` implementation. */
function referenceEdgeLengthState(
  graph: Graph,
  costs: RoutingCostState,
  options: EdgeLengthOptions
): bigint {
  let flags = 0;
  if (options.includeNodeSizes === true) flags |= 1;
  if (options.enforceMinimumGap === true) flags |= 2;
  if (options.penalizeDirection === true) flags |= 4;
  const bytes: number[] = [flags];
  for (const v of [graph.cellSize, costs.turn, costs.nonCenterPort, costs.crossing]) {
    bytes.push(...word(float64bits(v)));
  }
  for (const n of graph.nodes) {
    if (n.topLeft === undefined) return 0n;
    for (const v of [n.topLeft.x, n.topLeft.y, n.width, n.height])
      bytes.push(...word(float64bits(v)));
    // The id comes before the geometry.
    bytes.splice(bytes.length - 4 * 8, 0, ...idWord(n.id));
    for (const e of n.edges) bytes.push(...idWord(e.id));
  }
  for (const ea of options.edgeAbductions ?? []) {
    bytes.push(...idWord(ea.edge.id));
    for (const node of [ea.originallyFrom, ea.originallyTo, ea.currentTo, ea.currentFrom]) {
      if (node !== undefined) bytes.push(...idWord(node.id));
    }
  }
  return fnv64a(bytes);
}

/** Go's `newLargeEdgeLengthGraph` (edge_length_fanout_test.go). */
function newLargeEdgeLengthGraph(): Graph {
  const g = newGraph();
  const container = newNode(1000, 400, 300);
  container.topLeft = newPoint(-600, -500);
  addNewNodeToContainer(g, undefined, container);
  const nodes: Node[] = [];
  for (let i = 0; i < 150; i++) {
    const node = newNode(i + 1, 20 + (i % 7), 10 + (i % 3));
    node.topLeft = newPoint((i % 15) * 60, Math.trunc(i / 15) * 45 + (i % 4) * 3);
    let parent: Node | undefined;
    if (i % 25 === 3) {
      parent = container;
      node.topLeft = newPoint(-580 + (i % 5) * 40, -480 + (i % 3) * 30);
    }
    nodes.push(node);
    addNewNodeToContainer(g, parent, node);
    if (i > 0) {
      const e = connect(g, nodes[i - 1] as Node, node);
      if (i % 9 === 0)
        e.label = { text: 'label', position: 0, width: 20, height: 8, positionFixed: false };
    }
    if (i >= 17 && i % 4 === 1) connect(g, node, nodes[i - 17] as Node);
  }
  connect(g, container, nodes[0] as Node);
  computeCellSize(g);
  return g;
}

describe('placementEdgeLengthState', () => {
  it('matches FNV-1a over the little-endian words', () => {
    const g = newLargeEdgeLengthGraph();
    g.edges.forEach((e, i) => {
      e.id = i + 1;
    });
    (g.edges[3] as { id: EntityId }).id = entityId(2n ** 60n + 5n);
    (g.nodes[3] as Node).topLeft = newPoint(-0, Infinity);
    (g.nodes[4] as Node).width = NaN;
    (g.nodes[5] as { id: EntityId }).id = entityId(-7);
    (g.nodes[6] as { id: EntityId }).id = entityId(2n ** 62n + 1234567n);
    const n = (i: number): Node => g.nodes[i] as Node;
    const abductions: EdgeAbduction[] = [
      {
        edge: g.edges[0]!,
        originallyFrom: n(1),
        originallyTo: undefined,
        currentTo: n(2),
        currentFrom: undefined,
      },
      {
        edge: g.edges[1]!,
        originallyTo: n(3),
        currentFrom: n(4),
        currentTo: n(5),
        originallyFrom: n(6),
      },
    ];
    const costsList: RoutingCostState[] = [
      { crossing: 0, turn: 0, nonCenterPort: 0 },
      { turn: 1.5, nonCenterPort: 0.25, crossing: 7 },
    ];
    for (const costs of costsList) {
      for (let flags = 0; flags < 8; flags++) {
        for (const abd of [undefined, abductions]) {
          const options: EdgeLengthOptions = {
            edgeAbductions: abd,
            includeNodeSizes: (flags & 1) !== 0,
            enforceMinimumGap: (flags & 2) !== 0,
            penalizeDirection: (flags & 4) !== 0,
          };
          expect(placementEdgeLengthState(g, costs, options), `flags ${flags}`).toBe(
            referenceEdgeLengthState(g, costs, options)
          );
        }
      }
    }
    (g.nodes[7] as Node).topLeft = undefined;
    expect(placementEdgeLengthState(g, { crossing: 0, turn: 0, nonCenterPort: 0 }, {})).toBe(0n);
  });
});
