// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/placement/sized_optimizer_test.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/placement/sized_optimizer_test.go (d2
// 411e9ce52): `TestIterPlacementsAroundPoint`.
import { describe, expect, it } from 'vitest';
import { addNodeUnchecked, newGraph } from '../layoutgraph/graph.ts';
import { newNode } from '../layoutgraph/node.ts';
import { iterPlacementsAroundPoint } from './optimizer-placements.ts';

describe('placement candidates', () => {
  it('visits the point and the node box around it (TestIterPlacementsAroundPoint)', () => {
    const graph = newGraph();
    const node = newNode(1, 10, 10);
    addNodeUnchecked(graph, node);
    graph.cellSize = 2;

    const points: string[] = [];
    iterPlacementsAroundPoint(node, { x: 5, y: 5 }, true, (x, y) => {
      points.push(`${x},${y}`);
      return false;
    });

    const expected = [
      // Corners.
      [0, 0],
      [0, 10],
      [10, 0],
      [10, 10],
      // The four sides.
      ...[2, 4, 6, 8].flatMap((v) => [
        [v, 0],
        [0, v],
        [10, v],
        [v, 10],
      ]),
    ];
    for (const [x, y] of expected) expect(points).toContain(`${x},${y}`);
  });
});
