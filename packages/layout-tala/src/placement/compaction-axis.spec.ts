// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/placement/compaction_test.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/placement/compaction_test.go (d2 411e9ce52):
// TestVisibilityGraphOverlap and TestVisibilityGraphInitialization. Its third test,
// TestShiftSubgraphsWontChange, is in compaction.spec.ts.
import { describe, expect, it } from 'vitest';
import { newPoint } from '../geo/point.ts';
import { addNode } from '../layoutgraph/graph-validation.ts';
import { newGraph } from '../layoutgraph/graph.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { newNode } from '../layoutgraph/node.ts';
import type { Node } from '../layoutgraph/node.ts';
import { visibilityEdges } from './compaction-axis.ts';

function placed(graph: Graph, id: number, w: number, h: number, x: number, y: number): Node {
  const node = newNode(id, w, h);
  node.topLeft = newPoint(x, y);
  addNode(graph, node);
  return node;
}

describe('visibilityEdges', () => {
  it('joins two overlapping nodes (TestVisibilityGraphOverlap)', () => {
    const graph = newGraph();
    const a = placed(graph, 1, 5, 5, 5, 5);
    const b = placed(graph, 2, 5, 5, 6, 5);
    const vEdges = visibilityEdges(graph, true, true);
    expect(vEdges.length).toBe(1);
    expect(vEdges[0]?.from).toBe(a);
    expect(vEdges[0]?.to).toBe(b);
  });

  it('joins each pair that sees the other along the axis (TestVisibilityGraphInitialization)', () => {
    //                                      +--------------+
    //                                      |              |
    //                                      |              |
    // +----+                               |      D       |
    // |    |                   +--------+  |              |
    // |    |                   |        |  |              |
    // | A  |                   |        |  +--------------+
    // |    |      +------+     |    C   |
    // |    |      |      |     |        |
    // +----+      |  B   |     +--------+
    //             |      |
    //             +------+
    const graph = newGraph();
    const a = placed(graph, 1, 4, 6, 0, 4);
    const b = placed(graph, 2, 6, 4, 12, 8);
    const c = placed(graph, 3, 9, 5, 25, 5);
    const d = placed(graph, 4, 9, 6, 38, 1);
    const vEdges = visibilityEdges(graph, true, true);
    for (const [from, to] of [
      [a, b],
      [a, c],
      [a, d],
      [b, c],
      [c, d],
    ]) {
      expect(vEdges.some((e) => e.from === from && e.to === to)).toBe(true);
    }
  });
});
