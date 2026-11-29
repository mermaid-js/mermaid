// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/placement/compaction_test.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/placement/compaction_test.go
// (TestShiftSubgraphsWontChange; its visibility tests are in compaction-axis.spec.ts) and
// atomicity_test.go (TestCompactionRejectsIncompleteOptions) (d2 411e9ce52).
//
// Not ported from atomicity_test.go: TestCompactionPostInflationCancellationRestoresExact-
// SubtreePositions, TestCompactionPostInflationPanicRestoresExactSubtreePositions and
// TestCompactionSubgraphSnapshotCancellationRestoresExactState. Each interrupts compaction from
// a context's `Err`, which the port does not have (README, "Context").
import { describe, expect, it } from 'vitest';
import { newPoint } from '../geo/point.ts';
import { addNode } from '../layoutgraph/graph-validation.ts';
import { connect, newGraph } from '../layoutgraph/graph.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { newNode } from '../layoutgraph/node.ts';
import type { Node } from '../layoutgraph/node.ts';
import { newRunContext } from '../layoutgraph/run-context.ts';
import { HORIZONTAL_AXIS } from './axis.ts';
import { inflateAlongAxis, visibilityEdges } from './compaction-axis.ts';
import { compaction, shiftSubgraphs } from './compaction.ts';
import type { CompactionOptions } from './compaction.ts';

describe('shiftSubgraphs', () => {
  it('does not move a subgraph whose edge length cannot change (TestShiftSubgraphsWontChange)', () => {
    // Nodes 15 and 19 are one visibility subgraph on one vertical line: moving the root 15 moves
    // 19 too, so their edge length never changes. Starting the best length at +Inf instead of
    // the current one took the first move and pushed them apart on every round.
    const g = newGraph();
    const add = (id: number, w: number, h: number, x: number, y: number): Node => {
      const n = addNode(g, newNode(id, w, h));
      n.topLeft = newPoint(x, y);
      return n;
    };
    const n15 = add(15, 49, 60, -180, -60);
    const n19 = add(19, 52, 46, -180, 60);
    const n21 = add(21, 57, 57, 540, 180);
    add(17, 60, 50, -300, 60);
    const n22 = add(22, 53, 47, 540, 60);
    const n18 = add(18, 50, 53, 540, 300);
    add(16, 51, 48, 660, -60);
    add(20, 52, 60, 660, -180);
    connect(g, n19, n15);
    connect(g, n22, n21);
    connect(g, n18, n21);
    g.cellSize = 60;
    const isHorizontal = false;
    const includeSizes = true;
    const factor = 2.4015748031496065;

    const vEdges = visibilityEdges(g, isHorizontal, includeSizes);
    inflateAlongAxis({ graph: g, isHorizontal, includeSizes, factor, vEdges, transition: false });
    const changed = shiftSubgraphs({
      graph: g,
      isHorizontal,
      includeSizes,
      factor,
      edgeAbductions: [],
      vEdges,
    });
    expect(changed).toBe(false);
  });
});

describe('compaction', () => {
  it.each<[string, CompactionOptions]>([
    ['missing axis', { axis: 0, factor: 1 }],
    ['missing factor', { axis: HORIZONTAL_AXIS, factor: 0 }],
  ])(
    'rejects incomplete options: %s (TestCompactionRejectsIncompleteOptions)',
    (_name, options) => {
      expect(() =>
        compaction(newRunContext('Test'), undefined as unknown as Graph, options)
      ).toThrow('TALA Compaction requires');
    }
  );
});
